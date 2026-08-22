# Evidence DPH

Next.js 16 aplikace pro evidenci daňových dokladů: fotky účtů, PDF, čtení přes **Mac Vision**, sestava A4 ve stylu Notability a import z **iDokladu podle DUZP**.

Běží v Dockeru na portu **3030**. Data jsou ve schématu `dph` databáze **dbfx** (`cover-postgres-1`, viz `/usr/local/bin/.db`).

## Start

1. Musí běžet Postgres `cover-postgres-1` (dbfx na `127.0.0.1:5433`).
2. Schéma: `/usr/local/bin/.db -f sql/001_dph.sql` a `/usr/local/bin/.db -f sql/003_workspaces.sql`
3. Vision musí běžet **na Macu** (Apple Vision nejde z Linux kontejneru):

```bash
python3 vision/server.py
```

4. Aplikace:

```bash
chmod +x start.sh
./start.sh
```

nebo jen `docker compose up --build` a Vision zvlášť.

Otevřete [http://localhost:3030](http://localhost:3030) — bez přihlášení, data patří testovacímu prostoru (`DEV_EMAIL`, výchozí `jmufin777@gmail.com`).

Veřejná adresa [https://dph.db3000.cz](https://dph.db3000.cz) (Cloudflare → tento Docker na portu 3030) vyžaduje OTP e-mailem. Data `jmares666@gmail.com` jsou sdílená s účetní.

Z telefonu ve stejné síti použijte IP počítače a stránku **Foto** (lze přidat na plochu).

## Co umí

- Nahrát fotografie a PDF, uložit stránky a přečíst je Mac Vision (volitelně dočistit AI).
- Fotit doklady přímo z mobilu.
- Ručně upravit sestavu: přesun, změna velikosti, automatické poskládání na A4, export PDF.
- Připojit iDoklad (Client ID / Secret v Nastavení) a přidat doklady, jejichž DUZP spadá do zvoleného měsíce.

## Proměnné

Viz `.env.example`. Údaje iDoklad a OpenAI lze zadat i v UI (Nastavení).

Správa e-mailů a sdílení prostorů: stránka **Uživatelé** (jen `AUTH_ADMIN_EMAILS`). Sdílení je vždy celý prostor, ne jednotlivé doklady.
