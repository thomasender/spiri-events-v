import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render as rtlRender, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { useState } from 'react';
import InstagramConsentField from '../../src/components/InstagramConsentField';
import InstagramConsentCard from '../../src/components/InstagramConsentCard';
import { DEFAULT_REGION_CONTEXT, RegionContext } from '../../src/hooks/useRegion';
import {
  buildInstagramExtraHandlesPatch,
  buildInstagramHandleOverridePatch,
  normalizeExtraHandles,
  normalizeInstagramHandle,
  resolveInstagramHandleOverride,
  resolveOrganizerProfileHandle,
} from '../../src/utils/instagramHandle';

// The consent field links to the privacy policy, so it needs a router.
const render = (ui: ReactElement) => rtlRender(ui, { wrapper: MemoryRouter });

describe('normalizeInstagramHandle', () => {
  it.each([
    ['@max.muster', '@max.muster'],
    ['  max_muster  ', '@max_muster'],
    ['@@max', '@max'],
    ['https://www.instagram.com/max/', '@max'],
  ])('accepts %s', (input, expected) => {
    expect(normalizeInstagramHandle(input)).toBe(expected);
  });

  it.each(['', '   ', '@', 'max muster', 'max-muster', 'ma$x', 'a'.repeat(31)])(
    'rejects %j',
    (input) => {
      expect(normalizeInstagramHandle(input)).toBeNull();
    }
  );
});

describe('resolveInstagramHandleOverride', () => {
  it('returns the normalised override when it differs from the profile', () => {
    expect(resolveInstagramHandleOverride(' @other ', '@mine')).toBe('@other');
  });
  it('returns null when empty, invalid or equal to the profile handle', () => {
    expect(resolveInstagramHandleOverride('', '@mine')).toBeNull();
    expect(resolveInstagramHandleOverride('no good!', '@mine')).toBeNull();
    expect(resolveInstagramHandleOverride('@MINE', 'mine')).toBeNull();
  });
});

describe('resolveOrganizerProfileHandle: the creator, never the editor', () => {
  const admin = { uid: 'admin' };
  const adminProfile = { socialMedia: { instagram: '@the_admin' } };
  const organizerPublic = { socialMedia: { instagram: '@the_organizer' } };

  it("admin editing a user's event gets the creator's public handle", () => {
    const event = { createdBy: 'organizer' };
    expect(
      resolveOrganizerProfileHandle({
        event,
        user: admin,
        ownProfile: adminProfile,
        organizerPublicProfile: organizerPublic,
      })
    ).toBe('@the_organizer');
    // Creator does not share the handle publicly: empty, not the admin's.
    expect(
      resolveOrganizerProfileHandle({
        event,
        user: admin,
        ownProfile: adminProfile,
        organizerPublicProfile: null,
      })
    ).toBe('');
  });

  it("admin's own event and a new event use the admin's profile", () => {
    for (const event of [{ createdBy: 'admin' }, null]) {
      expect(
        resolveOrganizerProfileHandle({
          event,
          user: admin,
          ownProfile: adminProfile,
          organizerPublicProfile: organizerPublic,
        })
      ).toBe('@the_admin');
    }
  });
});

describe('buildInstagramHandleOverridePatch', () => {
  it('leaves an unchanged override alone, also when the creator handle is unknown', () => {
    expect(
      buildInstagramHandleOverridePatch({
        consent: true,
        input: '@event_name',
        organizerHandle: '',
        stored: '@event_name',
      })
    ).toEqual({});
    expect(
      buildInstagramHandleOverridePatch({
        consent: true,
        input: '',
        organizerHandle: '@org',
        stored: undefined,
      })
    ).toEqual({});
  });

  it('writes a changed override, or null when reset to the profile handle', () => {
    expect(
      buildInstagramHandleOverridePatch({
        consent: true,
        input: '@neu',
        organizerHandle: '@org',
        stored: '@alt',
      })
    ).toEqual({ instagramHandleOverride: '@neu' });
    expect(
      buildInstagramHandleOverridePatch({
        consent: true,
        input: '',
        organizerHandle: '@org',
        stored: '@alt',
      })
    ).toEqual({ instagramHandleOverride: null });
  });

  it('does not touch the stored value without consent', () => {
    expect(
      buildInstagramHandleOverridePatch({
        consent: false,
        input: '',
        organizerHandle: '',
        stored: '@alt',
      })
    ).toEqual({});
  });
});

describe('normalizeExtraHandles', () => {
  it('normalizes, drops invalid, duplicates and the main handle, keeps at most 2', () => {
    expect(normalizeExtraHandles(['a', '@A', 'bad name', '@main', '@b', '@c'], '@Main')).toEqual([
      '@a',
      '@b',
    ]);
  });
  it('treats a missing or non-list value as empty', () => {
    expect(normalizeExtraHandles(undefined, '@main')).toEqual([]);
    expect(normalizeExtraHandles('@a', null)).toEqual([]);
  });
});

describe('buildInstagramExtraHandlesPatch', () => {
  const base = { consent: true, mainHandle: '@org' };
  it('is empty when unchanged, also when nothing was ever stored', () => {
    expect(buildInstagramExtraHandlesPatch({ ...base, list: [], stored: undefined })).toEqual({});
    expect(buildInstagramExtraHandlesPatch({ ...base, list: ['@a'], stored: ['@a'] })).toEqual({});
  });
  it('writes the new list, also an empty one when all were removed', () => {
    expect(buildInstagramExtraHandlesPatch({ ...base, list: ['a'], stored: [] })).toEqual({
      instagramExtraHandles: ['@a'],
    });
    expect(buildInstagramExtraHandlesPatch({ ...base, list: [], stored: ['@a'] })).toEqual({
      instagramExtraHandles: [],
    });
  });
  it('does not touch the stored value without consent', () => {
    expect(
      buildInstagramExtraHandlesPatch({ ...base, consent: false, list: [], stored: ['@a'] })
    ).toEqual({});
  });
});

describe('InstagramConsentField for an organizer (admin edit)', () => {
  it('names the organizer profile and offers editing when no handle is known', () => {
    render(
      <InstagramConsentField
        checked
        onChange={() => {}}
        instagramHandle=""
        forOrganizer
        handleOverride=""
        onHandleOverrideChange={() => {}}
      />
    );
    const hint = screen.getByTestId('instagram-consent-hint').textContent;
    expect(hint).toContain('aus dem Profil des Veranstalters');
    expect(hint).not.toContain('deinem Profil');
    expect(screen.getByTestId('instagram-handle-edit')).toBeTruthy();
  });
});

function Harness({ onOverride }: { onOverride?: (v: string) => void }) {
  const [override, setOverride] = useState('');
  return (
    <InstagramConsentField
      checked
      onChange={() => {}}
      instagramHandle="@petermathis_pm"
      handleOverride={override}
      onHandleOverrideChange={(v: string) => {
        setOverride(v);
        onOverride?.(v);
      }}
    />
  );
}

describe('InstagramConsentField handle editing', () => {
  it('turns the handle into an input inline and uses the entered handle', () => {
    const spy = vi.fn();
    render(<Harness onOverride={spy} />);
    expect(screen.getByTestId('instagram-handle-text').textContent).toBe('@petermathis_pm');

    fireEvent.click(screen.getByTestId('instagram-handle-edit'));
    const input = screen.getByTestId('instagram-handle-input') as HTMLInputElement;
    expect(input.value).toBe('@petermathis_pm');

    fireEvent.change(input, { target: { value: '@andere.person' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(spy).toHaveBeenCalledWith('@andere.person');
    expect(screen.queryByTestId('instagram-handle-input')).toBeNull();
    expect(screen.getByTestId('instagram-handle-text').textContent).toBe('@andere.person');
  });

  it('discards invalid input and keeps the previous handle', () => {
    const spy = vi.fn();
    render(<Harness onOverride={spy} />);
    fireEvent.click(screen.getByTestId('instagram-handle-edit'));
    fireEvent.change(screen.getByTestId('instagram-handle-input'), {
      target: { value: 'kein gültiger name' },
    });
    fireEvent.blur(screen.getByTestId('instagram-handle-input'));
    expect(spy).not.toHaveBeenCalled();
    expect(screen.getByTestId('instagram-handle-text').textContent).toBe('@petermathis_pm');
  });
});

describe('Instagram channel named after the event region', () => {
  const regions = [
    { id: 'vorarlberg', name: 'Vorarlberg' },
    { id: 'tirol', name: 'Tirol', instagramHandle: '@tribetirol' },
    { id: 'wien', name: 'Wien' },
  ];
  const renderField = (regionId?: string) =>
    render(
      <RegionContext.Provider value={{ ...DEFAULT_REGION_CONTEXT, allRegions: regions } as never}>
        <InstagramConsentField checked={false} onChange={() => {}} regionId={regionId} />
      </RegionContext.Provider>
    );
  const label = () => screen.getByTestId('instagram-consent').querySelector('label')!.textContent;

  it("defaults to the Vorarlberg channel (today's wording)", () => {
    renderField();
    expect(label()).toContain(
      'Mein Event darf an anderen Orten geteilt werden (z. B. Social Media, Partner-Webseiten, Telegram- und WhatsApp-Gruppen)'
    );
    expect(label()).toContain('Auf Instagram (@tribevorarlberg) darf mein Instagram-Profil');
  });

  it('links to section 12 of the privacy policy', () => {
    renderField();
    expect(label()).toContain('an anderen Orten');
    expect(screen.getByTestId('instagram-consent-details-link')).toHaveAttribute(
      'href',
      '/datenschutz#social-media'
    );
  });

  it('names the handle of the event region', () => {
    renderField('tirol');
    expect(label()).toContain('Auf Instagram (@tribetirol) darf mein Instagram-Profil');
  });

  it('names no account for a region without a handle; the box stays usable', () => {
    renderField('wien');
    expect(label()).toContain('Auf Instagram darf mein Instagram-Profil');
    expect(label()).not.toContain('@tribevorarlberg');
    expect(screen.getByTestId('instagram-consent-checkbox')).not.toBeDisabled();
  });

  it('the profile card follows the current region', () => {
    render(
      <RegionContext.Provider
        value={{ ...DEFAULT_REGION_CONTEXT, allRegions: regions, region: regions[2] } as never}
      >
        <InstagramConsentCard checked={false} onSave={async () => {}} />
      </RegionContext.Provider>
    );
    const hint = screen.getByTestId('instagram-consent-card').textContent;
    expect(hint).toContain('an anderen Orten geteilt werden');
    expect(hint).toContain('Derzeit ist nur Instagram angebunden:');
  });

  it('the profile card names no account when the page names no region', () => {
    render(
      <RegionContext.Provider
        value={{ ...DEFAULT_REGION_CONTEXT, allRegions: regions, namedRegion: null } as never}
      >
        <InstagramConsentCard checked={false} onSave={async () => {}} />
      </RegionContext.Provider>
    );
    const hint = screen.getByTestId('instagram-consent-card').textContent;
    expect(hint).toContain('an anderen Orten geteilt werden');
    expect(hint).toContain('Derzeit ist nur Instagram angebunden:');
    expect(hint).not.toContain('@tribevorarlberg');
  });
});

function ExtraHarness({ checked = true, initial = [] }: { checked?: boolean; initial?: string[] }) {
  const [extras, setExtras] = useState<string[]>(initial);
  return (
    <InstagramConsentField
      checked={checked}
      onChange={() => {}}
      instagramHandle="@petermathis_pm"
      handleOverride=""
      onHandleOverrideChange={() => {}}
      extraHandles={extras}
      onExtraHandlesChange={setExtras}
    />
  );
}

describe('InstagramConsentField extra Instagram names', () => {
  const add = (value: string) => {
    fireEvent.click(screen.getByTestId('instagram-extra-add'));
    const input = screen.getByTestId('instagram-extra-input');
    fireEvent.change(input, { target: { value } });
    fireEvent.keyDown(input, { key: 'Enter' });
  };
  const listed = () =>
    Array.from(screen.queryByTestId('instagram-extra-list')?.querySelectorAll('li') ?? []).map(
      (li) => li.textContent
    );

  it('offers the link only while consent is given', () => {
    const { unmount } = render(<ExtraHarness checked={false} />);
    expect(screen.queryByTestId('instagram-extra-add')).toBeNull();
    unmount();
    render(<ExtraHarness />);
    expect(screen.getByTestId('instagram-extra-add').textContent).toContain(
      'weiteren Instagram-Namen hinzufügen'
    );
  });

  it('adds a normalized name and removes it again', () => {
    render(<ExtraHarness />);
    add('https://www.instagram.com/zweite.person/');
    expect(listed()).toEqual(['@zweite.person✕']);
    fireEvent.click(screen.getByTestId('instagram-extra-remove'));
    expect(listed()).toEqual([]);
  });

  it('discards invalid input and ignores the main name and duplicates', () => {
    render(<ExtraHarness />);
    add('kein gültiger name');
    add('@PeterMathis_PM');
    expect(listed()).toEqual([]);
    add('@eins');
    add('EINS');
    expect(listed()).toEqual(['@eins✕']);
  });

  it('hides the link once two names are added', () => {
    render(<ExtraHarness />);
    add('@eins');
    add('@zwei');
    expect(listed()).toHaveLength(2);
    expect(screen.queryByTestId('instagram-extra-add')).toBeNull();
  });
});
