# Magic Import

"Magic Import" fills the event wizard (`/admin/new`, new events only; editing uses `EventForm`
and has no block) from a link, a pasted text and/or up to 5 photos. **No AI / LLM**: everything
is read by fixed rules (Trello 828, Thomas: "ohne KI, best effort"). Nothing is saved by the
import; the person checks a preview and saves through the unchanged wizard.

## Flow

1. `MagicImportBlock` (above step 1, signed-in only; guests see "Melde dich an, um Magic
   Import zu nutzen" and the login keeps the draft) collects text + photos and calls
   `runMagicImport` (`src/lib/magicImport.js`).
2. Sources:
   - **Link** (the field holds only a URL, also without `https://`): callable `magicImport`
     (`functions/src/magicImport.ts`, europe-west3, sign-in, App Check, rate limit 30/h). It
     fetches the page (`magicImportFetch.ts`: http/https only, every DNS answer must be
     public, max. 3 redirects, 2 MB, HTML/text only, 30 s) and returns JSON-LD Events (incl.
     `@graph`), Open Graph, cleaned page text and image URLs (`magicImportSource.ts`).
     Instagram / Facebook / Threads / TikTok / LinkedIn are not fetched (login wall) and give
     the ticket's error text. `{ imageUrl }` returns one page photo (JPEG/PNG/WebP, magic
     bytes checked, 8 MB, 20/h) as base64, because the CSP shows no foreign images.
   - **Text**: parsed in the browser only.
   - **Photos**: `magicImportPhotos.js` shrinks to 2000 px via canvas (drops EXIF), reads the
     text with Tesseract (`deu+eng`, LSTM). Few words (< 12) = mood photo, more = flyer.
     HEIC works only where the browser decodes it (Safari); elsewhere a friendly error.
3. `magicImportParse.js` turns text / page / OCR text into `fields[key] = { value,
confidence: 'high' | 'low', hint? }` (dates resolved against today in Europe/Vienna).
4. `mapMagicImport` (`magicImportMap.js`) maps only `high` values onto the form, never over a
   filled field (answers merely remembered from the last event - Kategorie, Ort, Anmeldung,
   Webseite, Beitrag - count as free while untouched; an address with a matching postcode beats
   a remembered city; an unclear category is only suggested) (Veranstalter / Kontakt become suggestions, the organizer e-mail is never
   touched, the Social-Media consent is never set, @names are only offered in step 4).
   Category only on a clear hit, Ort only on a unique hit (`confidentPlace`), Beitrag stays
   "Kostenlos" and is marked when no price is found.
5. `MagicImportPreview` shows the result with the event page's classes; every area has a
   pencil (Enter / blur / "Übernehmen" apply, Escape / "Abbrechen" discard) and writes into
   the wizard's `formData`. Photos are offered: mood photo -> "Als Titelbild verwenden"
   (`handleImageSelect`), flyer -> "Flyer in die Beschreibung einfügen"
   (`uploadDescriptionImage`). "Weiter" opens the first wizard step that misses something,
   "Zurück zum Formular" step 1, "Neuen Import starten" (also in the success bar) throws
   everything away: form, cover, saved draft and marks. An import into a form that already holds
   a title, description or cover asks first: "Alles ersetzen" or "Nur leere Felder füllen". Afterwards the block is a one-line success bar and the wizard marks the fields.

## Draft storage

The import only changes `formData` (and the cover image through the normal handler), so the
draft (`wizardDraftStorage.js`, `wizardDraftFiles.js`) saves it as usual. The preview and the
markings are not part of the draft: after a reload the form is filled, without the preview.

## OCR files and CSP

`vite.config.ts` (`ocrAssets`) serves / emits `/ocr/worker.min.js`, `/ocr/core/*-lstm.wasm.js`
and `/ocr/lang/{deu,eng}.traineddata.gz` from `node_modules` (tesseract.js,
tesseract.js-core, @tesseract.js-data/*); they are kept out of the PWA precache. The worker is
loaded from our origin (`workerBlobURL: false`, no `blob:` worker); WebAssembly needs
`'wasm-unsafe-eval'` in `script-src` (firebase.json, `tests/lib/hostingCsp.spec.ts`).

## Privacy

Datenschutzerklärung section 22 (`#magic-import`). Logs contain only the failure reason.
