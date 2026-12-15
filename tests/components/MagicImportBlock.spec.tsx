import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const runMagicImport = vi.hoisted(() => vi.fn());
vi.mock('../../src/lib/magicImport', () => ({ runMagicImport }));

import MagicImportBlock, {
  MAGIC_IMPORT_PRIVACY_PATH,
  MAGIC_IMPORT_TEXT,
  MagicFieldNote,
} from '../../src/components/MagicImportBlock';
import { PhotoError } from '../../src/lib/magicImportPhotos';
import { MAGIC_HINTS } from '../../src/utils/magicImportMap';

function type(value: string) {
  fireEvent.change(screen.getByLabelText(MAGIC_IMPORT_TEXT.label), { target: { value } });
}
const start = () => fireEvent.click(screen.getByTestId('magic-import-start'));
const photo = (name = 'flyer.jpg', type = 'image/jpeg', size = 1000) => {
  const file = new File(['x'], name, { type });
  Object.defineProperty(file, 'size', { value: size });
  return file;
};
const addPhotos = (...files: File[]) =>
  fireEvent.change(screen.getByTestId('magic-import-file'), { target: { files } });

beforeEach(() => {
  runMagicImport.mockReset();
  let n = 0;
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:${++n}`);
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
});

describe('MagicImportBlock', () => {
  it('shows the ticket texts, the privacy note (no AI service) and no "Alle übernehmen"', () => {
    render(<MagicImportBlock onImport={vi.fn()} />);
    expect(screen.getByText(MAGIC_IMPORT_TEXT.eyebrow)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: MAGIC_IMPORT_TEXT.heading })).toBeInTheDocument();
    expect(screen.getByText(MAGIC_IMPORT_TEXT.description)).toBeInTheDocument();
    expect(screen.getByText(MAGIC_IMPORT_TEXT.info)).toBeInTheDocument();
    expect(screen.getByPlaceholderText(MAGIC_IMPORT_TEXT.placeholder)).toBeInTheDocument();
    expect(screen.getByText(MAGIC_IMPORT_TEXT.upload)).toBeInTheDocument();
    expect(screen.getByText(MAGIC_IMPORT_TEXT.uploadHint)).toBeInTheDocument();
    expect(screen.getByTestId('magic-import-counter')).toHaveTextContent('0 / 5 Fotos');
    expect(screen.getByRole('button', { name: MAGIC_IMPORT_TEXT.button })).toBeInTheDocument();
    expect(screen.getByText(/nur in deinem Browser gelesen/)).toBeInTheDocument();
    expect(screen.queryByText(/Dienstleister/)).toBeNull();
    expect(screen.getByRole('link', { name: 'Datenschutzerklärung' })).toHaveAttribute(
      'href',
      MAGIC_IMPORT_PRIVACY_PATH
    );
    expect(screen.getByText(MAGIC_IMPORT_TEXT.scrollHint)).toBeInTheDocument();
    expect(screen.queryByText(/Alle übernehmen/)).toBeNull();
    // The file input is hidden but reachable with the keyboard (not display: none).
    expect(screen.getByTestId('magic-import-file')).toHaveAttribute(
      'accept',
      'image/*,.heic,.heif'
    );
    expect(screen.getByTestId('magic-import-file')).not.toHaveAttribute('tabindex', '-1');
  });

  it('guests see the block with "Melde dich an, um Magic Import zu nutzen", no input', () => {
    const onLogin = vi.fn();
    render(<MagicImportBlock isGuest onImport={vi.fn()} onLogin={onLogin} />);
    expect(screen.getByTestId('magic-import-guest')).toHaveTextContent(
      'Melde dich an, um Magic Import zu nutzen'
    );
    expect(screen.queryByLabelText(MAGIC_IMPORT_TEXT.label)).toBeNull();
    expect(screen.queryByTestId('magic-import-start')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: MAGIC_IMPORT_TEXT.guestButton }));
    expect(onLogin).toHaveBeenCalled();
  });

  it('empty input: error text, nothing is read', () => {
    render(<MagicImportBlock onImport={vi.fn()} />);
    start();
    expect(screen.getByTestId('magic-import-error')).toHaveTextContent(
      MAGIC_IMPORT_TEXT.errorEmpty
    );
    expect(runMagicImport).not.toHaveBeenCalled();
  });

  it('button: shine only with input, loading text, disabled while reading', async () => {
    let finish: (v: unknown) => void = () => {};
    runMagicImport.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const onImport = vi.fn().mockResolvedValue(true);
    render(<MagicImportBlock onImport={onImport} />);
    const button = screen.getByTestId('magic-import-start');
    expect(button.className).not.toContain('magic-import-button--shine');
    type('Kakao am Sa, 14.3., 19 Uhr');
    expect(button.className).toContain('magic-import-button--shine');
    start();
    expect(button).toBeDisabled();
    expect(button).toHaveTextContent(MAGIC_IMPORT_TEXT.loading);
    expect(button).toHaveAttribute('aria-busy', 'true');
    finish({ status: 'ok', fields: {} });
    await waitFor(() => expect(onImport).toHaveBeenCalledWith({ status: 'ok', fields: {} }));
    expect(runMagicImport).toHaveBeenCalledWith({
      input: 'Kakao am Sa, 14.3., 19 Uhr',
      photos: [],
    });
    await waitFor(() => expect(button).not.toBeDisabled());
  });

  it('photos: thumbnails with alt text and remove button, counter, "Foto wird gelesen …"', async () => {
    runMagicImport.mockReturnValue(new Promise(() => {}));
    render(<MagicImportBlock onImport={vi.fn()} />);
    addPhotos(photo('a.jpg'), photo('b.png', 'image/png'));
    expect(screen.getByTestId('magic-import-counter')).toHaveTextContent('2 / 5 Fotos');
    expect(screen.getByAltText('Hochgeladenes Foto 1')).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: 'Foto entfernen' })[0]);
    expect(screen.getByTestId('magic-import-counter')).toHaveTextContent('1 / 5 Fotos');
    start();
    expect(screen.getByTestId('magic-import-start')).toHaveTextContent(
      MAGIC_IMPORT_TEXT.loadingPhoto
    );
    expect(runMagicImport.mock.calls[0][0].photos).toHaveLength(1);
  });

  it('max. 5 photos: the sixth is refused with "Maximal 5 Fotos auf einmal."', () => {
    render(<MagicImportBlock onImport={vi.fn()} />);
    addPhotos(photo('1.jpg'), photo('2.jpg'), photo('3.jpg'), photo('4.jpg'));
    addPhotos(photo('5.jpg'), photo('6.jpg'));
    expect(screen.getByTestId('magic-import-counter')).toHaveTextContent('5 / 5 Fotos');
    expect(screen.getByTestId('magic-import-error')).toHaveTextContent(
      MAGIC_IMPORT_TEXT.errorTooMany
    );
  });

  it('wrong format or over 10 MB: the format error, the photo is not added', () => {
    render(<MagicImportBlock onImport={vi.fn()} />);
    addPhotos(photo('flyer.gif', 'image/gif'));
    expect(screen.getByTestId('magic-import-error')).toHaveTextContent(
      MAGIC_IMPORT_TEXT.errorFormat
    );
    addPhotos(photo('big.jpg', 'image/jpeg', 11 * 1024 * 1024));
    expect(screen.getByTestId('magic-import-counter')).toHaveTextContent('0 / 5 Fotos');
    // HEIC is accepted for a try (Safari can read it).
    addPhotos(photo('IMG_1.HEIC', ''));
    expect(screen.getByTestId('magic-import-counter')).toHaveTextContent('1 / 5 Fotos');
  });

  it('a pasted screenshot becomes a photo, pasted text stays text', () => {
    render(<MagicImportBlock onImport={vi.fn()} />);
    const textarea = screen.getByLabelText(MAGIC_IMPORT_TEXT.label);
    fireEvent.paste(textarea, { clipboardData: { files: [photo('shot.png', 'image/png')] } });
    expect(screen.getByTestId('magic-import-counter')).toHaveTextContent('1 / 5 Fotos');
  });

  it('drag & drop onto the field adds photos and marks the field while dragging', () => {
    render(<MagicImportBlock onImport={vi.fn()} />);
    const field = screen.getByTestId('magic-import-field');
    fireEvent.dragOver(field, { dataTransfer: { types: ['Files'] } });
    expect(field.className).toContain('magic-import-field--drag');
    fireEvent.drop(field, { dataTransfer: { files: [photo()], types: ['Files'] } });
    expect(field.className).not.toContain('magic-import-field--drag');
    expect(screen.getByTestId('magic-import-counter')).toHaveTextContent('1 / 5 Fotos');
  });

  it.each([
    [{ status: 'link-unreadable' }, MAGIC_IMPORT_TEXT.errorLink],
    [{ status: 'photo-unreadable' }, MAGIC_IMPORT_TEXT.errorPhoto],
    [{ status: 'nothing-found' }, MAGIC_IMPORT_TEXT.errorNothing],
  ])('result %o -> its error text', async (result, text) => {
    runMagicImport.mockResolvedValue(result);
    render(<MagicImportBlock onImport={vi.fn()} />);
    type('https://www.instagram.com/p/abc');
    start();
    expect(await screen.findByTestId('magic-import-error')).toHaveTextContent(text);
  });

  it('nothing taken over -> "nichts gefunden"; HEIC the browser cannot open -> its hint', async () => {
    runMagicImport.mockResolvedValueOnce({ status: 'ok', fields: {} });
    const { unmount } = render(<MagicImportBlock onImport={vi.fn().mockResolvedValue(false)} />);
    type('Hallo');
    start();
    expect(await screen.findByTestId('magic-import-error')).toHaveTextContent(
      MAGIC_IMPORT_TEXT.errorNothing
    );
    unmount();
    runMagicImport.mockRejectedValueOnce(new PhotoError('heic'));
    render(<MagicImportBlock onImport={vi.fn()} />);
    type('x');
    start();
    expect(await screen.findByTestId('magic-import-error')).toHaveTextContent(
      MAGIC_IMPORT_TEXT.errorHeic
    );
  });

  it('rate limit and other server errors have their own texts', async () => {
    runMagicImport.mockRejectedValueOnce({ code: 'functions/resource-exhausted' });
    render(<MagicImportBlock onImport={vi.fn()} />);
    type('le-studio.at');
    start();
    expect(await screen.findByTestId('magic-import-error')).toHaveTextContent(
      MAGIC_IMPORT_TEXT.errorLimit
    );
    runMagicImport.mockRejectedValueOnce(new Error('boom'));
    start();
    await waitFor(() =>
      expect(screen.getByTestId('magic-import-error')).toHaveTextContent(
        MAGIC_IMPORT_TEXT.errorGeneric
      )
    );
  });

  it('collapsed: the one-line success bar with "Neuen Import starten"', () => {
    const onRestart = vi.fn();
    render(<MagicImportBlock collapsed onImport={vi.fn()} onRestart={onRestart} />);
    expect(screen.getByTestId('magic-import-success')).toHaveTextContent(MAGIC_IMPORT_TEXT.success);
    fireEvent.click(screen.getByTestId('magic-import-restart'));
    expect(onRestart).toHaveBeenCalled();
  });
});

describe('MagicFieldNote', () => {
  it('filled, missing (with hint) and a suggestion with "Übernehmen"', () => {
    const onAccept = vi.fn();
    const { rerender } = render(<MagicFieldNote state="filled" testId="t" />);
    expect(screen.getByTestId('t-filled')).toHaveTextContent(MAGIC_HINTS.filled);
    rerender(<MagicFieldNote state="missing" hint="Extra." testId="t" />);
    expect(screen.getByTestId('t-missing')).toHaveTextContent(`${MAGIC_HINTS.missing} Extra.`);
    rerender(<MagicFieldNote suggestion={{ label: 'Le Studio' }} onAccept={onAccept} testId="t" />);
    expect(screen.getByTestId('t-suggestion')).toHaveTextContent('Gefunden: Le Studio');
    fireEvent.click(screen.getByRole('button', { name: 'Übernehmen' }));
    expect(onAccept).toHaveBeenCalled();
  });
});
