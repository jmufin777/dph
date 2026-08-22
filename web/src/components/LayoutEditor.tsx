"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePeriod } from "./PeriodContext";
import {
  isImageItem,
  isInvoiceListItem,
  isTextItem,
  makeInvoiceListItem,
  makeInvoiceSheet,
  normalizeCrop,
} from "@/lib/layout-items";
import {
  A4_HEIGHT,
  A4_WIDTH,
  PAGE_MARGIN,
  type DocumentPage,
  type DocumentRecord,
  type LayoutCrop,
  type LayoutItem,
  type LayoutPage,
  type PeriodLayout,
} from "@/lib/types";

type PagesByDoc = { doc: DocumentRecord; pages: DocumentPage[] };

type MoveDrag = {
  mode: "move";
  item: LayoutItem;
  fromPage: number;
  grabX: number;
  grabY: number;
};

type ResizeDrag = {
  mode: "resize";
  id: string;
  pageIndex: number;
  startW: number;
  startH: number;
  startX: number;
  startY: number;
  originX: number;
  originY: number;
};

type CropDrag = {
  mode: "crop";
  id: string;
  pageIndex: number;
  edge: "l" | "r" | "t" | "b";
  start: LayoutCrop;
  originX: number;
  originY: number;
};

type PlaceDrag = {
  mode: "place";
  doc: DocumentRecord;
  page: DocumentPage;
  w: number;
  h: number;
  grabX: number;
  grabY: number;
};

type ReorderDrag = {
  mode: "reorder";
  from: number;
};

type Drag = MoveDrag | ResizeDrag | PlaceDrag | CropDrag | ReorderDrag;

type Hover =
  | { kind: "page"; index: number; x: number; y: number }
  | { kind: "insert"; index: number };

const MIN_SIZE = 48;

type ViewMode = "row" | "cols2" | "cols3" | "stack";

const VIEW_MODES: { id: ViewMode; label: string }[] = [
  { id: "row", label: "Vedle sebe" },
  { id: "cols2", label: "2 v řadě" },
  { id: "cols3", label: "3 v řadě" },
  { id: "stack", label: "Pod sebou" },
];

const VIEW_KEY = "dph-sestava-view";

export function LayoutEditor() {
  const { period } = usePeriod();
  const [layout, setLayout] = useState<PeriodLayout | null>(null);
  const [pages, setPages] = useState<LayoutPage[]>([{ items: [] }]);
  const [docs, setDocs] = useState<PagesByDoc[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [view, setView] = useState<ViewMode>("row");
  const [saving, setSaving] = useState("");
  const [hover, setHover] = useState<Hover | null>(null);
  const [reorderFrom, setReorderFrom] = useState<number | null>(null);
  const drag = useRef<Drag | null>(null);
  const pagesRef = useRef(pages);
  const hoverRef = useRef<Hover | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const scrollRaf = useRef<number>(0);
  const skipClick = useRef(false);
  const originPtr = useRef({ x: 0, y: 0 });
  const userZoom = useRef(false);
  pagesRef.current = pages;

  const pageW = layout?.page_width ?? A4_WIDTH;
  const pageH = layout?.page_height ?? A4_HEIGHT;

  const applyDefaultPack = useCallback(async () => {
    if (!period) return;
    const res = await fetch(`/api/layout/${period.id}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    const data = (await res.json()) as { layout: PeriodLayout };
    setLayout(data.layout);
    setPages(data.layout.pages);
    setSaving("Výchozí mřížka");
  }, [period]);

  const load = useCallback(async () => {
    if (!period) return;
    const res = await fetch(`/api/layout/${period.id}`);
    const data = (await res.json()) as {
      layout: PeriodLayout | null;
      pagesByDoc: PagesByDoc[];
    };
    setDocs(data.pagesByDoc ?? []);
    setLayout(data.layout);
    const saved = data.layout?.pages ?? [];
    const hasItems = saved.some((page) => page.items.length);
    if (hasItems) {
      setPages(saved);
      return;
    }
    const hasDocs = (data.pagesByDoc ?? []).some((group) => group.pages.length);
    if (hasDocs) {
      await applyDefaultPack();
      return;
    }
    setPages([{ items: [] }]);
  }, [period, applyDefaultPack]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const stored = window.localStorage.getItem(VIEW_KEY);
    if (stored === "stack") {
      window.localStorage.setItem(VIEW_KEY, "row");
      setView("row");
      return;
    }
    if (stored && VIEW_MODES.some((mode) => mode.id === stored)) {
      setView(stored as ViewMode);
    }
  }, []);

  const fitZoom = useCallback(
    (mode: ViewMode) => {
      const board = boardRef.current;
      if (!board) return;
      const cols = mode === "cols3" ? 3 : mode === "stack" ? 1 : 2;
      const next = Math.max(0.35, Math.min(2.4, (board.clientWidth / cols - 40) / pageW));
      setZoom(Number(next.toFixed(2)));
    },
    [pageW],
  );

  useEffect(() => {
    const board = boardRef.current;
    if (!board) return;
    const ro = new ResizeObserver(() => {
      if (!userZoom.current) fitZoom(view);
    });
    ro.observe(board);
    if (!userZoom.current) fitZoom(view);
    return () => ro.disconnect();
  }, [view, fitZoom, pages.length]);

  function changeView(next: ViewMode) {
    setView(next);
    window.localStorage.setItem(VIEW_KEY, next);
    userZoom.current = false;
    requestAnimationFrame(() => fitZoom(next));
  }

  function changeZoom(next: number) {
    userZoom.current = true;
    setZoom(Number(clamp(next, 0.3, 4).toFixed(2)));
  }

  const placed = useMemo(() => {
    const ids = new Set<string>();
    for (const page of pages) {
      for (const item of page.items) if (item.pageId) ids.add(item.pageId);
    }
    return ids;
  }, [pages]);

  const allDocs = useMemo(() => docs.map((group) => group.doc), [docs]);

  const unused = useMemo(
    () =>
      docs.flatMap(({ doc, pages: pgs }) =>
        pgs.filter((p) => !placed.has(p.id)).map((page) => ({ doc, page })),
      ),
    [docs, placed],
  );

  const persist = useCallback(
    async (next: LayoutPage[]) => {
      if (!period) return;
      setSaving("Ukládám…");
      await fetch(`/api/layout/${period.id}`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ pages: next, page_width: pageW, page_height: pageH }),
      });
      setSaving("Uloženo");
    },
    [period, pageW, pageH],
  );

  function updatePages(mutator: (prev: LayoutPage[]) => LayoutPage[], save = true) {
    setPages((prev) => {
      const next = mutator(prev);
      pagesRef.current = next;
      if (save) void persist(next);
      return next;
    });
  }

  function fittedRect(page: DocumentPage) {
    const w = page.width_px ?? 1000;
    const h = page.height_px ?? 1400;
    const usableW = pageW - PAGE_MARGIN * 2;
    const usableH = pageH - PAGE_MARGIN * 2;
    const scale = Math.min(usableW / w, usableH / h);
    return {
      x: PAGE_MARGIN + (usableW - w * scale) / 2,
      y: PAGE_MARGIN + (usableH - h * scale) / 2,
      w: w * scale,
      h: h * scale,
    };
  }

  function addAsOwnSheet(doc: DocumentRecord, page: DocumentPage) {
    const fit = fittedRect(page);
    updatePages((prev) => [
      ...prev,
      {
        items: [
          {
            id: crypto.randomUUID(),
            documentId: doc.id,
            pageId: page.id,
            ...fit,
          },
        ],
      },
    ]);
  }

  function currentScale() {
    const el = boardRef.current?.querySelector("[data-page]") as HTMLElement | null;
    if (!el) return zoom;
    return el.getBoundingClientRect().width / pageW;
  }

  function hitTest(clientX: number, clientY: number): Hover | null {
    const board = boardRef.current;
    if (!board) return null;
    const inserts = [...board.querySelectorAll<HTMLElement>("[data-insert]")];
    for (const el of inserts) {
      const r = el.getBoundingClientRect();
      if (clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) {
        return { kind: "insert", index: Number(el.dataset.insert) };
      }
    }
    const nodes = [...board.querySelectorAll<HTMLElement>("[data-page]")];
    const scale = currentScale();
    for (const el of nodes) {
      const r = el.getBoundingClientRect();
      if (clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) {
        return {
          kind: "page",
          index: Number(el.dataset.page),
          x: (clientX - r.left) / scale,
          y: (clientY - r.top) / scale,
        };
      }
    }
    let nearest: Hover | null = null;
    let best = 72;
    for (const el of nodes) {
      const r = el.getBoundingClientRect();
      const dx = clientX < r.left ? r.left - clientX : clientX > r.right ? clientX - r.right : 0;
      const dy = clientY < r.top ? r.top - clientY : clientY > r.bottom ? clientY - r.bottom : 0;
      const dist = Math.hypot(dx, dy);
      if (dist < best) {
        best = dist;
        nearest = {
          kind: "page",
          index: Number(el.dataset.page),
          x: clamp((clientX - r.left) / scale, 0, pageW),
          y: clamp((clientY - r.top) / scale, 0, pageH),
        };
      }
    }
    return nearest;
  }

  function showGhost(clientX: number, clientY: number, w: number, h: number, src: string) {
    const el = ghostRef.current;
    if (!el) return;
    const scale = currentScale();
    el.hidden = false;
    el.style.width = `${w * scale}px`;
    el.style.height = `${h * scale}px`;
    el.style.transform = `translate(${clientX}px, ${clientY}px)`;
    const img = el.querySelector("img");
    if (img && src) img.src = src;
  }

  function hideGhost() {
    const el = ghostRef.current;
    if (!el) return;
    el.hidden = true;
  }

  function autoScroll(clientX: number, clientY: number) {
    const board = boardRef.current;
    if (!board) return;
    const r = board.getBoundingClientRect();
    const edge = 72;
    let dx = 0;
    let dy = 0;
    if (clientY < r.top + edge) dy = -Math.ceil((edge - (clientY - r.top)) / 3);
    if (clientY > r.bottom - edge) dy = Math.ceil((edge - (r.bottom - clientY)) / 3);
    if (clientX < r.left + edge) dx = -Math.ceil((edge - (clientX - r.left)) / 3);
    if (clientX > r.right - edge) dx = Math.ceil((edge - (r.right - clientX)) / 3);
    if (!dx && !dy) {
      if (scrollRaf.current) cancelAnimationFrame(scrollRaf.current);
      scrollRaf.current = 0;
      return;
    }
    board.scrollTop += dy;
    board.scrollLeft += dx;
    if (!scrollRaf.current) {
      scrollRaf.current = requestAnimationFrame(() => {
        scrollRaf.current = 0;
        const state = drag.current;
        if (!state || state.mode === "resize") return;
      });
    }
  }

  function placeOnPage(item: LayoutItem, target: Extract<Hover, { kind: "page" }>, grabX: number, grabY: number) {
    return {
      ...item,
      x: clamp(target.x - grabX, 0, pageW - item.w),
      y: clamp(target.y - grabY, 0, pageH - item.h),
    };
  }

  function commitMove() {
    const state = drag.current;
    const target = hoverRef.current;
    drag.current = null;
    hideGhost();
    setHover(null);
    if (!state) return;

    if (state.mode === "reorder") {
      setReorderFrom(null);
      const target = hoverRef.current;
      if (!target) {
        void persist(pagesRef.current);
        return;
      }
      let to = target.index;
      updatePages((prev) => {
        if (target.kind === "page" && to === state.from) return prev;
        if (target.kind === "insert" && (to === state.from || to === state.from + 1)) return prev;
        const next = prev.map((page) => ({ ...page, items: [...page.items] }));
        const [sheet] = next.splice(state.from, 1);
        if (!sheet) return prev;
        if (target.kind === "insert") {
          if (to > state.from) to -= 1;
        } else if (to > state.from) {
          to -= 1;
        }
        next.splice(clamp(to, 0, next.length), 0, sheet);
        return next;
      });
      return;
    }

    if (state.mode === "resize" || state.mode === "crop") {
      void persist(pagesRef.current);
      return;
    }

    if (state.mode === "place") {
      if (!target) return;
      const item: LayoutItem = {
        id: crypto.randomUUID(),
        documentId: state.doc.id,
        pageId: state.page.id,
        x: 0,
        y: 0,
        w: state.w,
        h: state.h,
      };
      if (target.kind === "insert") {
        const fit = fittedRect(state.page);
        updatePages((prev) => {
          const next = prev.map((p) => ({ ...p, items: [...p.items] }));
          next.splice(target.index, 0, { items: [{ ...item, ...fit }] });
          return next;
        });
        return;
      }
      updatePages((prev) => {
        const next = prev.map((p) => ({ ...p, items: [...p.items] }));
        next[target.index] = {
          ...next[target.index],
          items: [...next[target.index].items, placeOnPage(item, target, state.grabX, state.grabY)],
        };
        return next;
      });
      return;
    }

    if (!target) {
      void persist(pagesRef.current);
      return;
    }

    if (target.kind === "insert") {
      updatePages((prev) => {
        const next = prev.map((p) => ({ ...p, items: p.items.filter((i) => i.id !== state.item.id) }));
        next.splice(target.index, 0, { items: [placeOnPage(state.item, { kind: "page", index: target.index, x: state.item.w / 2, y: state.item.h / 2 }, state.item.w / 2, state.item.h / 2)] });
        return next.length ? next : [{ items: [] }];
      });
      return;
    }

    updatePages((prev) => {
      const next = prev.map((p) => ({ ...p, items: p.items.filter((i) => i.id !== state.item.id) }));
      while (next.length <= target.index) next.push({ items: [] });
      next[target.index] = {
        ...next[target.index],
        items: [...next[target.index].items, placeOnPage(state.item, target, state.grabX, state.grabY)],
      };
      return next;
    });
  }

  useEffect(() => {
    function onMove(event: PointerEvent) {
      const state = drag.current;
      if (!state) return;
      if (state.mode === "reorder") {
        const nextHover = hitTest(event.clientX, event.clientY);
        hoverRef.current = nextHover;
        setHover((prev) => (hoverKey(prev) === hoverKey(nextHover) ? prev : nextHover));
        autoScroll(event.clientX, event.clientY);
        return;
      }
      if (state.mode === "crop") {
        const scale = currentScale();
        const dx = (event.clientX - state.originX) / scale / Math.max(1, pageW);
        const dy = (event.clientY - state.originY) / scale / Math.max(1, pageH);
        const next = { ...state.start };
        if (state.edge === "l") {
          const x = clamp(state.start.x + dx, 0, state.start.x + state.start.w - 0.08);
          next.w = state.start.w - (x - state.start.x);
          next.x = x;
        }
        if (state.edge === "r") next.w = clamp(state.start.w + dx, 0.08, 1 - state.start.x);
        if (state.edge === "t") {
          const y = clamp(state.start.y + dy, 0, state.start.y + state.start.h - 0.08);
          next.h = state.start.h - (y - state.start.y);
          next.y = y;
        }
        if (state.edge === "b") next.h = clamp(state.start.h + dy, 0.08, 1 - state.start.y);
        updatePages(
          (prev) =>
            prev.map((page, idx) =>
              idx !== state.pageIndex
                ? page
                : {
                    ...page,
                    items: page.items.map((item) => (item.id === state.id ? { ...item, crop: next } : item)),
                  },
            ),
          false,
        );
        return;
      }
      if (state.mode === "resize") {
        const scale = currentScale();
        const dw = (event.clientX - state.originX) / scale;
        const ratio = state.startH / state.startW;
        updatePages(
          (prev) =>
            prev.map((page, idx) => {
              if (idx !== state.pageIndex) return page;
              return {
                ...page,
                items: page.items.map((item) => {
                  if (item.id !== state.id) return item;
                  const w = clamp(state.startW + dw, MIN_SIZE, pageW - state.startX);
                  return { ...item, w, h: clamp(w * ratio, MIN_SIZE, pageH - state.startY) };
                }),
              };
            }),
          false,
        );
        return;
      }

      const w = state.mode === "move" ? state.item.w : state.w;
      const h = state.mode === "move" ? state.item.h : state.h;
      const src =
        state.mode === "move" ? pageThumb(state.item.pageId) : fileUrl(state.page.storage_path);
      showGhost(event.clientX - state.grabX * currentScale(), event.clientY - state.grabY * currentScale(), w, h, src);
      if (
        Math.abs(event.clientX - originPtr.current.x) + Math.abs(event.clientY - originPtr.current.y) >
        8
      ) {
        skipClick.current = true;
      }
      const nextHover = hitTest(event.clientX, event.clientY);
      hoverRef.current = nextHover;
      setHover((prev) => (hoverKey(prev) === hoverKey(nextHover) ? prev : nextHover));
      autoScroll(event.clientX, event.clientY);
    }

    function onUp() {
      if (!drag.current) return;
      if (scrollRaf.current) cancelAnimationFrame(scrollRaf.current);
      scrollRaf.current = 0;
      commitMove();
    }

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [pageW, pageH]);

  function startMove(event: React.PointerEvent, item: LayoutItem, pageIndex: number) {
    event.preventDefault();
    event.stopPropagation();
    skipClick.current = false;
    originPtr.current = { x: event.clientX, y: event.clientY };
    setSelected(item.id);
    const scale = currentScale();
    const pageEl = (event.currentTarget as HTMLElement).closest("[data-page]") as HTMLElement | null;
    const r = pageEl?.getBoundingClientRect();
    const localX = r ? (event.clientX - r.left) / scale : item.x;
    const localY = r ? (event.clientY - r.top) / scale : item.y;
    drag.current = {
      mode: "move",
      item,
      fromPage: pageIndex,
      grabX: localX - item.x,
      grabY: localY - item.y,
    };
    showGhost(event.clientX - (localX - item.x) * scale, event.clientY - (localY - item.y) * scale, item.w, item.h, pageThumb(item.pageId));
  }

  function startResize(event: React.PointerEvent, item: LayoutItem, pageIndex: number) {
    event.preventDefault();
    event.stopPropagation();
    setSelected(item.id);
    drag.current = {
      mode: "resize",
      id: item.id,
      pageIndex,
      startW: item.w,
      startH: item.h,
      startX: item.x,
      startY: item.y,
      originX: event.clientX,
      originY: event.clientY,
    };
  }

  function startPlace(event: React.PointerEvent, doc: DocumentRecord, page: DocumentPage) {
    event.preventDefault();
    skipClick.current = false;
    originPtr.current = { x: event.clientX, y: event.clientY };
    const w = page.width_px ?? 1000;
    const h = page.height_px ?? 1400;
    const scale = Math.min(180 / w, 240 / h);
    const pw = Math.max(90, w * scale);
    const ph = Math.max(90, h * scale);
    drag.current = {
      mode: "place",
      doc,
      page,
      w: pw,
      h: ph,
      grabX: pw / 2,
      grabY: ph / 2,
    };
    setSelected(null);
    showGhost(event.clientX - pw / 2, event.clientY - ph / 2, pw, ph, fileUrl(page.storage_path));
  }

  function removeItem(id: string) {
    updatePages((prev) => prev.map((p) => ({ ...p, items: p.items.filter((i) => i.id !== id) })));
    setSelected(null);
  }

  function addPage() {
    updatePages((prev) => [...prev, { items: [] }]);
  }

  function startReorder(event: React.PointerEvent, pageIndex: number) {
    event.preventDefault();
    event.stopPropagation();
    skipClick.current = false;
    originPtr.current = { x: event.clientX, y: event.clientY };
    drag.current = { mode: "reorder", from: pageIndex };
    setReorderFrom(pageIndex);
    setSelected(null);
  }

  function addInvoiceSheet() {
    updatePages((prev) => [...prev, makeInvoiceSheet(pageW, pageH)]);
  }

  function addNoteBox() {
    updatePages((prev) => {
      const box = makeInvoiceListItem(pageW, pageH);
      if (!prev.length) return [{ items: [box] }];
      const next = prev.map((p) => ({ ...p, items: [...p.items] }));
      const target = selected
        ? next.find((p) => p.items.some((item) => item.id === selected)) ?? next[next.length - 1]
        : next[next.length - 1];
      const stack = target.items.filter(isInvoiceListItem).length;
      box.x = PAGE_MARGIN + stack * 12;
      box.y = PAGE_MARGIN + stack * 12;
      target.items.push(box);
      return next;
    });
  }

  function startCrop(event: React.PointerEvent, item: LayoutItem, pageIndex: number, edge: CropDrag["edge"]) {
    event.preventDefault();
    event.stopPropagation();
    setSelected(item.id);
    drag.current = {
      mode: "crop",
      id: item.id,
      pageIndex,
      edge,
      start: normalizeCrop(item.crop),
      originX: event.clientX,
      originY: event.clientY,
    };
  }

  function updateItem(id: string, patch: Partial<LayoutItem>) {
    updatePages((prev) =>
      prev.map((page) => ({
        ...page,
        items: page.items.map((item) => (item.id === id ? { ...item, ...patch } : item)),
      })),
    );
  }

  function removePage(index: number) {
    updatePages((prev) => {
      const next = prev.filter((_, i) => i !== index);
      return next.length ? next : [{ items: [] }];
    });
  }

  function fileUrl(path: string) {
    return `/api/files/${path}`;
  }

  function pageThumb(pageId?: string) {
    if (!pageId) return "";
    for (const group of docs) {
      const page = group.pages.find((p) => p.id === pageId);
      if (page) return fileUrl(page.storage_path);
    }
    return "";
  }

  useEffect(() => {
    const board = boardRef.current;
    if (!board) return;
    function onWheel(event: WheelEvent) {
      if (!event.ctrlKey && !event.metaKey && !event.altKey) return;
      event.preventDefault();
      const target = boardRef.current;
      if (!target) return;
      const rect = target.getBoundingClientRect();
      const cx = target.scrollLeft + (event.clientX - rect.left);
      const cy = target.scrollTop + (event.clientY - rect.top);
      setZoom((current) => {
        const next = clamp(current * (event.deltaY > 0 ? 0.88 : 1.14), 0.3, 4);
        const ratio = next / current;
        userZoom.current = true;
        target.scrollLeft = cx * ratio - (event.clientX - rect.left);
        target.scrollTop = cy * ratio - (event.clientY - rect.top);
        return Number(next.toFixed(2));
      });
    }
    board.addEventListener("wheel", onWheel, { passive: false });
    return () => board.removeEventListener("wheel", onWheel);
  }, []);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Delete" && event.key !== "Backspace") return;
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (tag === "TEXTAREA" || tag === "INPUT") return;
      if (!selected) return;
      event.preventDefault();
      removeItem(selected);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected]);

  const draggingId = drag.current?.mode === "move" ? drag.current.item.id : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void applyDefaultPack()}
          className="rounded-full bg-ink px-4 py-2 text-sm text-paper"
        >
          Automaticky poskládat
        </button>
        <button
          type="button"
          onClick={() => void applyDefaultPack()}
          className="rounded-full border border-ink px-4 py-2 text-sm"
        >
          Reset
        </button>
        <button
          type="button"
          onClick={addPage}
          className="rounded-full border border-ink px-4 py-2 text-sm"
        >
          Přidat list
        </button>
        <button
          type="button"
          onClick={addInvoiceSheet}
          className="rounded-full border border-ink px-4 py-2 text-sm"
        >
          + List faktur
        </button>
        <button
          type="button"
          onClick={addNoteBox}
          className="rounded-full border border-ink px-4 py-2 text-sm"
        >
          Přidat rozpis
        </button>
        {period && (
          <a
            href={`/api/layout/${period.id}/export`}
            className="rounded-full bg-stamp px-4 py-2 text-sm text-paper"
          >
            Stáhnout PDF
          </a>
        )}
        <div className="flex flex-wrap items-center gap-1 rounded-full border border-line bg-card p-1 text-sm">
          {VIEW_MODES.map((mode) => (
            <button
              key={mode.id}
              type="button"
              onClick={() => changeView(mode.id)}
              className={`rounded-full px-3 py-1 ${
                view === mode.id ? "bg-ink text-paper" : "text-ink-soft"
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-1 rounded-full border border-line bg-card p-1">
          <button
            type="button"
            className="grid h-9 w-9 place-items-center rounded-full text-lg leading-none hover:bg-paper-deep"
            onClick={() => changeZoom(zoom - 0.15)}
            aria-label="Zmenšit"
          >
            −
          </button>
          <input
            type="range"
            min={30}
            max={400}
            step={5}
            value={Math.round(zoom * 100)}
            onChange={(e) => changeZoom(Number(e.target.value) / 100)}
            className="h-9 w-28 cursor-pointer accent-stamp"
            title="Měřítko"
          />
          <button
            type="button"
            className="h-9 min-w-[4.5rem] rounded-full px-2 text-sm tabular-nums hover:bg-paper-deep"
            onClick={() => {
              userZoom.current = false;
              fitZoom(view);
            }}
            title="Přizpůsobit listům"
          >
            {Math.round(zoom * 100)} %
          </button>
          <button
            type="button"
            className="grid h-9 w-9 place-items-center rounded-full text-lg leading-none hover:bg-paper-deep"
            onClick={() => changeZoom(zoom + 0.15)}
            aria-label="Zvětšit"
          >
            +
          </button>
        </div>
        <span className="self-center text-sm text-muted">{saving}</span>
      </div>

      <div className="grid min-w-0 gap-4 lg:grid-cols-[200px_minmax(0,1fr)]">
        <aside className="rounded-2xl border border-line bg-card p-3">
          <h2 className="serif text-xl">Nepoužité</h2>
          <p className="mb-3 text-xs text-muted">
            × smaže kousek ze sestavy. Okraje označeného dokladu oříznou zbytek stránky. Ctrl +
            kolečko zvětší místo pod kurzorem.
          </p>
          <div className="grid grid-cols-2 gap-2">
            {unused.map(({ doc, page }) => (
              <button
                key={page.id}
                type="button"
                onPointerDown={(e) => startPlace(e, doc, page)}
                onClick={() => {
                  if (skipClick.current) return;
                  addAsOwnSheet(doc, page);
                }}
                className="overflow-hidden rounded border border-line bg-paper"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={fileUrl(page.storage_path)} alt="" className="aspect-[3/4] w-full object-contain" />
              </button>
            ))}
            {!unused.length && <p className="col-span-2 text-xs text-muted">Všechny stránky jsou v sestavě.</p>}
          </div>
        </aside>

        <div
          ref={boardRef}
          className={`min-w-0 max-h-[78vh] overflow-auto pb-8 ${
            view === "stack"
              ? "flex flex-col items-center"
              : view === "row"
                ? "flex flex-nowrap items-start gap-3"
                : "grid items-start justify-start gap-3"
          }`}
          style={
            view === "cols2"
              ? { gridTemplateColumns: "repeat(2, max-content)" }
              : view === "cols3"
                ? { gridTemplateColumns: "repeat(3, max-content)" }
                : undefined
          }
        >
          {pages.map((page, pageIndex) => (
            <div
              key={pageIndex}
              className={`${view === "stack" ? "flex flex-col items-center" : "flex flex-row items-start"} ${
                reorderFrom === pageIndex ? "opacity-50" : ""
              }`}
            >
              <InsertSlot
                index={pageIndex}
                active={hover?.kind === "insert" && hover.index === pageIndex}
                width={pageW * zoom}
                height={pageH * zoom}
                vertical={view !== "stack"}
              />
              <div className="shrink-0 px-1" style={{ width: pageW * zoom }}>
                <div className="mb-1 flex items-center justify-between text-xs text-muted">
                  <button
                    type="button"
                    className="cursor-grab text-left hover:text-ink"
                    onPointerDown={(e) => startReorder(e, pageIndex)}
                    title="Přetáhnout a změnit pořadí listů"
                  >
                    {page.role === "invoices" ? `List ${pageIndex + 1} · faktury` : `List ${pageIndex + 1}`}
                  </button>
                  {pages.length > 1 && (
                    <button type="button" onClick={() => removePage(pageIndex)} className="text-stamp">
                      Odebrat list
                    </button>
                  )}
                </div>
                <div
                  data-page={pageIndex}
                  className={`relative bg-[#f7f1e4] shadow-[0_18px_40px_rgba(40,30,10,0.18)] paper-grid ${
                    hover?.kind === "page" && hover.index === pageIndex ? "ring-2 ring-stamp" : ""
                  }`}
                  style={{ width: pageW * zoom, height: pageH * zoom }}
                  onPointerDown={() => setSelected(null)}
                >
                  {page.items.map((item) => (
                    <div
                      key={item.id}
                      className={`group absolute cursor-grab touch-none overflow-hidden bg-white shadow-md ${
                        selected === item.id ? "ring-2 ring-stamp" : "ring-1 ring-ink/20"
                      } ${draggingId === item.id ? "opacity-30" : ""}`}
                      style={{
                        left: item.x * zoom,
                        top: item.y * zoom,
                        width: item.w * zoom,
                        height: item.h * zoom,
                      }}
                      onPointerDown={(e) => {
                        if ((e.target as HTMLElement).closest("textarea,button,[data-crop]")) return;
                        startMove(e, item, pageIndex);
                      }}
                    >
                      {isTextItem(item) ? (
                        <textarea
                          value={item.text ?? ""}
                          placeholder="Krátký rozpis…"
                          className="h-full w-full resize-none bg-[#fffdf8] p-2 text-[11px] leading-snug outline-none"
                          onPointerDown={(e) => e.stopPropagation()}
                          onChange={(e) => updateItem(item.id, { text: e.target.value })}
                        />
                      ) : isInvoiceListItem(item) ? (
                        <InvoiceTable docs={allDocs} />
                      ) : (
                        <CroppedImage src={pageThumb(item.pageId)} crop={item.crop} />
                      )}
                      <button
                        type="button"
                        className="absolute right-1 top-1 z-10 rounded-full bg-ink/85 px-1.5 text-[11px] text-paper opacity-0 group-hover:opacity-100"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => removeItem(item.id)}
                        title="Odebrat ze sestavy"
                      >
                        ×
                      </button>
                      {selected === item.id && draggingId !== item.id && (
                        <>
                          {isImageItem(item) && (
                            <>
                              <CropHandle edge="l" onPointerDown={(e) => startCrop(e, item, pageIndex, "l")} />
                              <CropHandle edge="r" onPointerDown={(e) => startCrop(e, item, pageIndex, "r")} />
                              <CropHandle edge="t" onPointerDown={(e) => startCrop(e, item, pageIndex, "t")} />
                              <CropHandle edge="b" onPointerDown={(e) => startCrop(e, item, pageIndex, "b")} />
                            </>
                          )}
                          <div
                            className="absolute bottom-0 right-0 z-10 h-5 w-5 cursor-nwse-resize bg-stamp"
                            onPointerDown={(e) => startResize(e, item, pageIndex)}
                          />
                        </>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ))}
          <InsertSlot
            index={pages.length}
            active={hover?.kind === "insert" && hover.index === pages.length}
            width={pageW * zoom}
            height={pageH * zoom}
            vertical={view !== "stack"}
          />
        </div>
      </div>

      <div
        ref={ghostRef}
        hidden
        className="pointer-events-none fixed left-0 top-0 z-50 overflow-hidden bg-white shadow-2xl ring-2 ring-stamp"
        style={{ willChange: "transform" }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img alt="" className="h-full w-full object-contain" draggable={false} />
      </div>
    </div>
  );
}

function InsertSlot({
  index,
  active,
  width,
  height,
  vertical,
}: {
  index: number;
  active: boolean;
  width: number;
  height: number;
  vertical: boolean;
}) {
  return (
    <div
      data-insert={index}
      className={`flex shrink-0 items-center justify-center rounded-full border border-dashed text-[11px] ${
        active ? "border-stamp bg-stamp/15 text-stamp" : "border-transparent text-muted/70"
      } ${vertical ? "mx-1" : "mx-auto my-1"}`}
      style={vertical ? { width: 28, height, writingMode: "vertical-rl" } : { width, height: 32 }}
    >
      {active ? "Pustit jako nový list" : "·"}
    </div>
  );
}

function CroppedImage({ src, crop }: { src: string; crop?: LayoutCrop }) {
  const box = normalizeCrop(crop);
  return (
    <div className="relative h-full w-full overflow-hidden bg-white">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt=""
        className="pointer-events-none absolute max-w-none"
        draggable={false}
        style={{
          left: `${(-box.x / box.w) * 100}%`,
          top: `${(-box.y / box.h) * 100}%`,
          width: `${100 / box.w}%`,
          height: `${100 / box.h}%`,
        }}
      />
    </div>
  );
}

function CropHandle({
  edge,
  onPointerDown,
}: {
  edge: "l" | "r" | "t" | "b";
  onPointerDown: (e: React.PointerEvent) => void;
}) {
  const pos =
    edge === "l"
      ? "left-0 top-0 h-full w-2 cursor-ew-resize"
      : edge === "r"
        ? "right-0 top-0 h-full w-2 cursor-ew-resize"
        : edge === "t"
          ? "left-0 top-0 h-2 w-full cursor-ns-resize"
          : "bottom-0 left-0 h-2 w-full cursor-ns-resize";
  return (
    <div
      data-crop={edge}
      className={`absolute z-10 bg-stamp/70 ${pos}`}
      onPointerDown={onPointerDown}
    />
  );
}

function vatNum(n: number) {
  return new Intl.NumberFormat("cs-CZ", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n);
}

function vatSide(docs: DocumentRecord[], issued: boolean) {
  return docs
    .filter((doc) => (issued ? doc.kind === "issued" : doc.kind === "received" || doc.kind === "receipt"))
    .map((doc) => Number(doc.amount_vat ?? 0))
    .filter((n) => Number.isFinite(n) && Math.abs(n) >= 0.01)
    .sort((a, b) => b - a);
}

function InvoiceTable({ docs }: { docs: DocumentRecord[] }) {
  const left = vatSide(docs, true);
  const right = vatSide(docs, false);
  const rows = Math.max(left.length, right.length, 1);
  const leftSum = left.reduce((sum, n) => sum + n, 0);
  const rightSum = right.reduce((sum, n) => sum + n, 0);
  const result = leftSum - rightSum;
  return (
    <div className="flex h-full flex-col bg-[linear-gradient(180deg,#fffdf8_0%,#f7f1e4_100%)] px-2.5 pb-2 pt-4">
      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full border-separate border-spacing-0 font-serif text-[9px] tabular-nums leading-none">
          <tbody>
            {Array.from({ length: rows }, (_, i) => (
              <tr key={i}>
                <td className="border-b border-line/35 py-1 pr-2.5 text-right text-stamp/90">
                  {left[i] != null ? vatNum(left[i]) : ""}
                </td>
                <td className="w-px bg-line/70 p-0" />
                <td className="border-b border-line/35 py-1 pl-2.5 text-right text-ledger">
                  {right[i] != null ? vatNum(right[i]) : ""}
                </td>
              </tr>
            ))}
            <tr>
              <td className="border-t-2 border-ink/70 pt-1.5 text-right text-[10px] text-stamp">
                {vatNum(leftSum)}
              </td>
              <td className="w-px bg-line/70 p-0" />
              <td className="border-t-2 border-ink/70 pt-1.5 text-right text-[10px] text-ledger">
                {vatNum(rightSum)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div className="mt-1.5 flex items-baseline justify-end gap-1 border-t border-stamp/30 pt-1.5">
        <span className="serif text-[13px] tabular-nums tracking-tight text-stamp">
          {vatNum(result)}
        </span>
      </div>
    </div>
  );
}

function hoverKey(h: Hover | null) {
  if (!h) return "";
  return `${h.kind}:${h.index}`;
}

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}
