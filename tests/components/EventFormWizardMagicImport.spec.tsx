import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';

const mockAuth = vi.hoisted(() => ({
  current: {
    user: { uid: 'user-uid', email: 'user@test.local', emailVerified: true } as unknown,
    role: null,
    canCreateEvents: true,
  },
}));
const runMagicImport = vi.hoisted(() => vi.fn());
const fetchPageImage = vi.hoisted(() => vi.fn());
const mockNavigate = vi.fn();

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return { ...actual, useNavigate: () => mockNavigate, useParams: () => ({}) };
});
vi.mock('../../src/hooks/useAuth', () => ({ useAuth: () => mockAuth.current }));
vi.mock('../../src/hooks/useProfile', () => ({ useProfile: () => ({ profile: null }) }));
vi.mock('../../src/hooks/useEvents', () => ({
  useEvents: () => ({ addEvent: vi.fn(), updateEvent: vi.fn() }),
  useAllEvents: () => ({ events: [], loading: false, error: null }),
  BEZIRKE: ['Bregenz', 'Dornbirn', 'Feldkirch', 'Bludenz'],
}));
vi.mock('../../src/hooks/useCategories', () => ({
  useCategories: () => ['Yoga', 'Meditation', 'Tanz', 'Sonstiges'],
}));
vi.mock('../../src/hooks/useDuplicateCheck', () => ({
  useDuplicateCheck: () => ({ findDuplicates: async () => [] }),
}));
vi.mock('../../src/lib/placeData', () => ({ loadPlaceIndex: async () => null }));
vi.mock('../../src/lib/magicImport', () => ({ runMagicImport, fetchPageImage }));

import EventFormWizard from '../../src/components/EventFormWizard';
import { MAGIC_IMPORT_TEXT } from '../../src/components/MagicImportBlock';
import { PREVIEW_TEXT } from '../../src/components/MagicImportPreview';
import { MAGIC_HINTS } from '../../src/utils/magicImportMap';
import { parseEventText } from '../../src/utils/magicImportParse';

const TEXT = `✨ Kakao-Zeremonie ✨
Sa, 14.3.2027, 19 Uhr
📍 Le Studio, Steinebach 7, Dornbirn
Ein Abend mit Kakao und Klang.
Veranstalterin: Anna Beispiel
Kontakt: anna@example.at
@le.studio #kakao`;

function result(text = TEXT, extra = {}) {
  return {
    status: 'ok',
    fields: parseEventText(text, { today: '2026-12-15' }).fields,
    sourceUrl: null,
    photos: [],
    pageImages: [],
    ...extra,
  };
}

function renderWizard() {
  return render(
    <HelmetProvider>
      <MemoryRouter initialEntries={['/admin/new']}>
        <EventFormWizard />
      </MemoryRouter>
    </HelmetProvider>
  );
}

async function importText(text = TEXT, extra = {}) {
  runMagicImport.mockResolvedValue(result(text, extra));
  fireEvent.change(screen.getByLabelText(MAGIC_IMPORT_TEXT.label), { target: { value: text } });
  fireEvent.click(screen.getByTestId('magic-import-start'));
  return screen.findByTestId('magic-preview');
}

beforeEach(() => {
  localStorage.clear();
  runMagicImport.mockReset();
  fetchPageImage.mockReset();
  mockNavigate.mockReset();
  mockAuth.current = {
    user: { uid: 'user-uid', email: 'user@test.local', emailVerified: true },
    role: null,
    canCreateEvents: true,
  };
});

describe('Magic Import in the event wizard: preview', () => {
  it('opens the preview like the event page, with marks; the wizard is hidden', async () => {
    renderWizard();
    const preview = await importText();
    expect(within(preview).getByRole('heading', { level: 1 })).toHaveTextContent('Kakao-Zeremonie');
    expect(screen.getByTestId('magic-preview-date')).toHaveTextContent('14. März 2027');
    expect(within(preview).getByText('19:00 Uhr')).toBeInTheDocument();
    expect(screen.getByTestId('magic-preview-place')).toHaveTextContent(
      'Le Studio, Steinebach 7, Dornbirn'
    );
    expect(screen.getByTestId('magic-preview-description')).toHaveTextContent(
      'Ein Abend mit Kakao und Klang.'
    );
    expect(screen.getByTestId('magic-preview-title-filled')).toHaveTextContent(MAGIC_HINTS.filled);
    // No price in the text: "Kostenlos" stays the default and is only marked.
    expect(within(preview).getByText('Kostenlos')).toBeInTheDocument();
    expect(screen.getByTestId('magic-preview-contribution-missing')).toHaveTextContent(
      MAGIC_HINTS.contributionDefault
    );
    expect(screen.getByTestId('magic-preview-category-missing')).toHaveTextContent(
      MAGIC_HINTS.missing
    );
    // The organizer and contact of the account stay; the finds are suggestions.
    expect(screen.getByTestId('magic-preview-organizer-name-suggestion')).toHaveTextContent(
      'Gefunden: Anna Beispiel'
    );
    expect(screen.getByTestId('magic-preview-kontakt-suggestion')).toHaveTextContent(
      'Gefunden: anna@example.at'
    );
    expect(screen.queryByTestId('magic-import-block')).toBeNull();
    expect(
      screen.getByLabelText('Veranstalter *', { selector: 'input#organizer\\.name' })
    ).not.toBeVisible();
  });

  it('every editable area has a pencil button with an aria-label', async () => {
    renderWizard();
    await importText();
    for (const label of [
      'Titelbild',
      'Titel',
      'Kategorie',
      'Beitrag',
      'Beschreibung',
      'Datum',
      'Uhrzeit',
      'Ort',
      'Veranstalter und Kontakt',
      'Anmeldung',
      'Webseite',
    ]) {
      expect(screen.getByRole('button', { name: PREVIEW_TEXT.edit(label) })).toBeInTheDocument();
    }
  });

  it('Enter applies an edit, Escape throws it away', async () => {
    renderWizard();
    await importText();
    fireEvent.click(screen.getByRole('button', { name: PREVIEW_TEXT.edit('Titel') }));
    const input = screen.getByLabelText('Titel *', { selector: '#magic-preview-title-input' });
    await waitFor(() => expect(input).toHaveFocus());
    fireEvent.change(input, { target: { value: 'Kakao & Klang' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(screen.getByTestId('magic-preview-title')).toHaveTextContent('Kakao & Klang');
    // Changed by hand: no longer "automatisch übernommen".
    expect(screen.queryByTestId('magic-preview-title-filled')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: PREVIEW_TEXT.edit('Uhrzeit') }));
    const time = screen.getByLabelText('Uhrzeit *', { selector: '#magic-preview-time-input' });
    fireEvent.change(time, { target: { value: '20:30' } });
    fireEvent.keyDown(time, { key: 'Escape' });
    expect(screen.getByText('19:00 Uhr')).toBeInTheDocument();
    expect(
      screen.queryByLabelText('Uhrzeit *', { selector: '#magic-preview-time-input' })
    ).toBeNull();
  });

  it('"Übernehmen" applies the Beitrag editor; the wizard gets the same formData', async () => {
    renderWizard();
    await importText();
    fireEvent.click(screen.getByRole('button', { name: PREVIEW_TEXT.edit('Beitrag') }));
    fireEvent.click(screen.getByLabelText('Gebühr'));
    fireEvent.change(screen.getByLabelText('Betrag'), { target: { value: '35' } });
    fireEvent.click(screen.getByTestId('magic-preview-contribution-apply'));
    expect(screen.getByTestId('magic-preview-contribution')).toHaveTextContent('35');

    fireEvent.click(screen.getByTestId('magic-preview-to-form'));
    expect(screen.queryByTestId('magic-preview')).toBeNull();
    expect(screen.getByTestId('magic-import-success')).toBeInTheDocument();
    expect(screen.getByLabelText('Veranstalter *')).toHaveValue('user');
  });

  it('"Weiter" opens the first step that misses something, with the usual error', async () => {
    renderWizard();
    await importText();
    fireEvent.click(screen.getByTestId('magic-preview-continue'));
    // Step 2: the Titelbild is missing (nothing is saved).
    expect(await screen.findByText('Bitte lade ein Titelbild hoch')).toBeInTheDocument();
    expect(screen.getByLabelText('Titel *')).toHaveValue('Kakao-Zeremonie');
    expect(screen.getByTestId('magic-title-filled')).toHaveTextContent(MAGIC_HINTS.filled);
  });

  it('"Neuen Import starten" in the preview restores the form as before', async () => {
    renderWizard();
    await importText();
    fireEvent.click(screen.getByTestId('magic-preview-restart'));
    expect(await screen.findByTestId('magic-import-block')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Weiter/ }));
    expect(await screen.findByLabelText('Titel *')).toHaveValue('');
  });

  it('"Neuen Import starten" in the success bar throws everything away', async () => {
    renderWizard();
    await importText();
    fireEvent.click(screen.getByTestId('magic-preview-restart'));
    await screen.findByTestId('magic-import-block');
    await importText('Yoga am Morgen\nSo, 21.3.2027, 8 Uhr');
    fireEvent.click(screen.getByRole('button', { name: PREVIEW_TEXT.toForm }));
    fireEvent.click(await screen.findByRole('button', { name: MAGIC_IMPORT_TEXT.restart }));
    fireEvent.click(await screen.findByRole('button', { name: /Weiter/ }));
    expect(await screen.findByLabelText('Titel *')).toHaveValue('');
  });

  it('an import into a filled form asks: replace everything or only fill the gaps', async () => {
    renderWizard();
    fireEvent.click(screen.getByRole('button', { name: /Weiter/ }));
    fireEvent.change(await screen.findByLabelText('Titel *'), { target: { value: 'Mein Titel' } });
    fireEvent.click(screen.getByRole('button', { name: 'Zurück' }));
    runMagicImport.mockResolvedValue(result());
    fireEvent.change(screen.getByLabelText(MAGIC_IMPORT_TEXT.label), { target: { value: TEXT } });
    fireEvent.click(screen.getByTestId('magic-import-start'));
    fireEvent.click(await screen.findByRole('button', { name: 'Alles ersetzen' }));
    const preview = await screen.findByTestId('magic-preview');
    expect(within(preview).getByRole('heading', { level: 1 })).toHaveTextContent('Kakao-Zeremonie');
  });

  it('mood photo -> "Als Titelbild verwenden", flyer -> only offered for the description', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x');
    renderWizard();
    const mood = new File(['m'], 'mood.jpg', { type: 'image/jpeg' });
    const flyer = new File(['f'], 'flyer.jpg', { type: 'image/jpeg' });
    await importText(TEXT, {
      photos: [
        { file: mood, kind: 'photo' },
        { file: flyer, kind: 'flyer' },
      ],
    });
    expect(screen.getAllByTestId('magic-preview-use-cover')).toHaveLength(1);
    expect(screen.getByText(PREVIEW_TEXT.flyerHint)).toBeInTheDocument();
    expect(screen.getByTestId('magic-preview-insert-flyer')).toHaveTextContent(
      PREVIEW_TEXT.flyerInsert
    );
    // Nothing is taken over by itself: still no Titelbild.
    expect(screen.getByText(PREVIEW_TEXT.noImage)).toBeInTheDocument();
  });

  it('never sets the Social-Media consent; @names are only offered', async () => {
    renderWizard();
    await importText();
    fireEvent.click(screen.getByTestId('magic-preview-to-form'));
    expect(screen.queryByTestId('magic-instagram-suggestion')).toBeNull();
    const draft = JSON.parse(localStorage.getItem('eventWizardDraft:user-uid') ?? '{}');
    expect(draft.instagramConsent ?? false).toBe(false);
    expect(draft.instagramExtraHandles ?? []).toEqual([]);
  });

  it('guests see the block with the login hint; the button keeps the draft and opens the login', () => {
    mockAuth.current = { user: null, role: null, canCreateEvents: false };
    renderWizard();
    expect(screen.getByTestId('magic-import-guest')).toHaveTextContent(MAGIC_IMPORT_TEXT.guest);
    fireEvent.click(screen.getByRole('button', { name: MAGIC_IMPORT_TEXT.guestButton }));
    expect(mockNavigate).toHaveBeenCalledWith('/login', {
      state: { from: '/admin/new', authMode: 'login', createEventDraft: true },
    });
    expect(localStorage.getItem('eventWizardDraft:guest')).not.toBeNull();
  });
});
