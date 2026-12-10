import { createPortal } from 'react-dom';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useSearchParams, Link, useNavigate } from 'react-router-dom';
import {
  CalendarDays,
  Mail,
  MessageSquare,
  PlusCircle,
  FileText,
  Trash2,
  ClipboardCheck,
  Tag,
  Palette,
  Users,
  Heart,
  Contact,
  Instagram,
  BarChart3,
  ShieldCheck,
  Info,
  MapPin,
  MailCheck,
  Flame,
  ChevronDown,
  Wallet,
  HelpCircle,
  ScrollText,
  Sparkles,
  TreePine,
  Bell,
  Download,
  Megaphone,
  HeartHandshake,
} from 'lucide-react';
import SeoMeta from '../components/SeoMeta';
import EventList from '../components/EventList';
import DraftsTab from '../components/DraftsTab';
import ReviewTab from '../components/ReviewTab';
import TrashTab from '../components/TrashTab';
import MessagesTab from '../components/MessagesTab';
import FeedbackTab from '../components/FeedbackTab';
import ChatTab from '../components/ChatTab';
import CategoriesTab from '../components/CategoriesTab';
import ThemeTab from '../components/ThemeTab';
import HelpersTab from '../components/HelpersTab';
import DonorsTab from '../components/DonorsTab';
import MembersTab from '../components/MembersTab';
import CommunityStoriesTab from '../components/CommunityStoriesTab';
import InstagramTab from '../components/InstagramTab';
import AnalyticsTab from '../components/AnalyticsTab';
import FunFactsTab from '../components/FunFactsTab';
import ReleaseNotesTab from '../components/ReleaseNotesTab';
import ModerationTab from '../components/ModerationTab';
import ModerationLogTab from '../components/ModerationLogTab';
import RegionsTab from '../components/RegionsTab';
import ImportTab from '../components/ImportTab';
import RegionAboutTab from '../components/RegionAboutTab';
import NoAccess from '../components/NoAccess';
import MailgunTab from '../components/MailgunTab';
import LedgerTab from '../components/LedgerTab';
import FaqTab from '../components/FaqTab';
import StaffNotificationsTab from '../components/StaffNotificationsTab';
import EmailVerificationBanner from '../components/EmailVerificationBanner';
import ClaimableEventsBanner from '../components/ClaimableEventsBanner';
import EventStatusMismatchBanner from '../components/EventStatusMismatchBanner';
import { useAdminIdentity } from '../hooks/useViewAs';
import { useEvents } from '../hooks/useEvents';
import { useReviewNotifications } from '../hooks/useReviewNotifications';
import { useHasMessages, useUnreadMessageCount } from '../hooks/useUnreadMessageCount';
import { useUnreadFeedbackCount, useHasFeedback } from '../hooks/useFeedbackList';
import { useTrashedEventsCount } from '../hooks/useTrashedEventsCount';
import { useStaffNotifications } from '../hooks/useStaffNotifications';
import { ADMIN_TABS, allowedAdminTabs, getStaffAccess } from '../utils/staffRoles';
import ChristmasTab from '../components/ChristmasTab';
import './AdminPage.css';

// Tabs are grouped into drop-down menus (QhQJFz04). `id` is the ?tab= value.
const TAB_GROUPS = [
  {
    id: 'events-group',
    label: 'Events',
    Icon: CalendarDays,
    tabs: [
      { id: 'events', label: 'Meine Events', Icon: CalendarDays },
      { id: 'drafts', label: 'Entwürfe', Icon: FileText },
      { id: 'review', label: 'Review', Icon: ClipboardCheck },
      { id: 'protokoll', label: 'Protokoll', Icon: ScrollText },
      { id: 'feedback', label: 'Feedback', Icon: MessageSquare },
    ],
  },
  {
    id: 'community',
    label: 'Community',
    Icon: Users,
    tabs: [
      { id: 'members', label: 'Mitglieder', Icon: Contact },
      { id: 'stories', label: 'Erfahrungen', Icon: HeartHandshake },
      { id: 'helpers', label: 'Helfer', Icon: Users },
      { id: 'donors', label: 'Spender', Icon: Heart },
      { id: 'categories', label: 'Kategorien', Icon: Tag },
    ],
  },
  {
    id: 'communication',
    label: 'Kommunikation',
    Icon: Mail,
    tabs: [
      { id: 'messages', label: 'Nachrichten', Icon: Mail },
      { id: 'chat', label: 'Chat', Icon: Flame },
      { id: 'instagram', label: 'Instagram', Icon: Instagram },
      { id: 'mailgun', label: 'E-Mail-Versand', Icon: MailCheck },
      { id: 'faq', label: 'FAQ', Icon: HelpCircle },
      { id: 'weihnachtsfeier', label: 'Weihnachtsfeier', Icon: TreePine },
    ],
  },
  {
    id: 'settings',
    label: 'Dashboard & Einstellungen',
    Icon: BarChart3,
    tabs: [
      { id: 'analytics', label: 'Statistik', Icon: BarChart3 },
      { id: 'funfacts', label: 'Fun Facts', Icon: Sparkles },
      { id: 'releasenotes', label: 'Was ist neu?', Icon: Megaphone },
      { id: 'ledger', label: 'Finanzen', Icon: Wallet },
      { id: 'theme', label: 'Theme', Icon: Palette },
      { id: 'trash', label: 'Papierkorb', Icon: Trash2 },
    ],
  },
  {
    id: 'regions-group',
    label: 'Regionen',
    Icon: MapPin,
    tabs: [
      { id: 'team', label: 'Team-Hinweise', Icon: Bell },
      { id: 'moderation', label: 'Moderation', Icon: ShieldCheck },
      { id: 'regions', label: 'Regionen', Icon: MapPin },
      { id: 'import', label: 'Import', Icon: Download },
      { id: 'about', label: 'Über uns', Icon: Info },
    ],
  },
];

const PANELS = {
  events: EventList,
  drafts: DraftsTab,
  review: ReviewTab,
  protokoll: ModerationLogTab,
  messages: MessagesTab,
  feedback: FeedbackTab,
  trash: TrashTab,
  categories: CategoriesTab,
  theme: ThemeTab,
  helpers: HelpersTab,
  donors: DonorsTab,
  members: MembersTab,
  stories: CommunityStoriesTab,
  chat: ChatTab,
  instagram: InstagramTab,
  analytics: AnalyticsTab,
  funfacts: FunFactsTab,
  releasenotes: ReleaseNotesTab,
  mailgun: MailgunTab,
  ledger: LedgerTab,
  faq: FaqTab,
  team: StaffNotificationsTab,
  moderation: ModerationTab,
  regions: RegionsTab,
  import: ImportTab,
  about: RegionAboutTab,
  weihnachtsfeier: ChristmasTab,
};

const VALID_TABS = new Set(ADMIN_TABS);

// "Ansicht als …" (docs/view-as-member.md): these panels read the member's
// data and hide every action. The other tabs of her role are listed, but
// show only a note: they would show the Super-Admin's own data or tools.
export const VIEW_AS_PANELS = new Set(['events', 'drafts', 'messages', 'trash']);

function ViewAsUnavailable() {
  return (
    <p className="admin-page-view-as-note" data-testid="view-as-unavailable">
      Diesen Bereich sieht das Mitglied in seiner Verwaltung. In der Ansicht als Mitglied wird er
      nicht angezeigt.
    </p>
  );
}

export default function AdminPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  // Inside "Ansicht als …" this is the member (read only), else the signed-in person.
  const {
    user,
    role,
    staffRegionIds,
    loading: authLoading,
    canCreateEvents,
    readOnly,
  } = useAdminIdentity();
  // Super-Admin: every tab. Regions-Moderator:in: Review, Nachrichten,
  // Papierkorb, Mitglieder, Helfer and Über uns of her regions (plus her own events). Everyone
  // else: their own events. A tab outside the list is blocked for the URL
  // too, with a "Kein Zugriff" state instead of the content.
  const access = getStaffAccess(role, staffRegionIds);
  const isAdmin = access.isSuperAdmin;
  const allowedTabs = useMemo(
    () => allowedAdminTabs({ isSuperAdmin: isAdmin, isRegionModerator: access.isRegionModerator }),
    [isAdmin, access.isRegionModerator]
  );
  const { count: unreadCount } = useUnreadMessageCount();
  const { hasMessages } = useHasMessages();
  // Feedback, team notes and the review dot belong to the signed-in staff
  // member: not read inside "Ansicht als …".
  const { count: unreadFeedbackCount } = useUnreadFeedbackCount(isAdmin && !readOnly);
  const { hasFeedback } = useHasFeedback(isAdmin && !readOnly);
  const { count: trashedCount } = useTrashedEventsCount();
  // Team notes (moderator applications, new moderators): staff only (Trello 6afc59ed).
  const { unreadCount: teamUnreadCount } = useStaffNotifications(
    user?.uid,
    allowedTabs.has('team') && !readOnly
  );
  const { events } = useEvents(user);

  const draftCount = useMemo(() => events.filter((e) => e.status === 'draft').length, [events]);
  const hashEventId = useMemo(() => {
    const hash = location.hash.replace(/^#/, '').trim();
    return hash || null;
  }, [location.hash]);
  const canReview = allowedTabs.has('review');
  // Only what is new since this account last opened Review (vX7TgrWN), not
  // every waiting event: the dot goes away once Review was opened.
  const { count: reviewCount, markSeen: markReviewSeen } = useReviewNotifications(
    user?.uid,
    canReview && !readOnly
  );

  const visibleTabs = useMemo(() => {
    return {
      events: true,
      drafts: draftCount > 0,
      review: canReview,
      protokoll: isAdmin,
      messages: hasMessages,
      feedback: isAdmin && hasFeedback && !readOnly,
      trash: trashedCount > 0,
      categories: isAdmin,
      theme: isAdmin,
      helpers: allowedTabs.has('helpers'),
      donors: isAdmin,
      members: allowedTabs.has('members'),
      // Staff decisions on reports: not inside "Ansicht als …".
      stories: allowedTabs.has('stories') && !readOnly,
      chat: allowedTabs.has('chat'),
      instagram: isAdmin,
      analytics: isAdmin,
      funfacts: isAdmin,
      releasenotes: isAdmin,
      team: allowedTabs.has('team'),
      moderation: isAdmin,
      regions: isAdmin,
      import: isAdmin,
      about: allowedTabs.has('about'),
      mailgun: isAdmin,
      ledger: isAdmin,
      faq: isAdmin,
      weihnachtsfeier: isAdmin,
    };
  }, [
    draftCount,
    hasMessages,
    isAdmin,
    canReview,
    allowedTabs,
    hasFeedback,
    trashedCount,
    readOnly,
  ]);

  const rawTab = searchParams.get('tab');
  // A known tab this role may not open: wait for the role, then say so.
  const forbiddenTab = Boolean(rawTab && VALID_TABS.has(rawTab) && !allowedTabs.has(rawTab));
  const activeTab = useMemo(() => {
    if (forbiddenTab) return authLoading ? 'loading' : 'no-access';
    if (rawTab && VALID_TABS.has(rawTab) && visibleTabs[rawTab]) return rawTab;
    return 'events';
  }, [rawTab, visibleTabs, forbiddenTab, authLoading]);

  useEffect(() => {
    if (readOnly || activeTab !== 'review' || reviewCount === 0) return;
    markReviewSeen().catch((err) => console.warn('Review seen not saved:', err?.code || err));
  }, [readOnly, activeTab, reviewCount, markReviewSeen]);

  const [openGroup, setOpenGroup] = useState(null);
  const [menuPos, setMenuPos] = useState({ top: 0, left: 0 });
  const tabsRef = useRef(null);

  // Mobile: the tab row scrolls and would clip the menu, so the menu is
  // position:fixed and placed from the toggle's viewport rect.
  const toggleGroup = (groupId, e) => {
    if (openGroup === groupId) {
      setOpenGroup(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - 228));
    setMenuPos({ top: rect.bottom, left });
    setOpenGroup(groupId);
  };

  useEffect(() => {
    if (!openGroup) return undefined;
    const onPointerDown = (e) => {
      if (e.target.closest?.('.admin-page-group-menu')) return;
      if (tabsRef.current && !tabsRef.current.contains(e.target)) setOpenGroup(null);
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setOpenGroup(null);
    };
    const onScroll = (e) => {
      if (!e.target.closest?.('.admin-page-group-menu')) setOpenGroup(null);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('scroll', onScroll, true);
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [openGroup]);

  // Red signal counts per tab; a group shows the sum of its tabs.
  const badges = {
    drafts: { count: draftCount, label: `${draftCount} Entwurf${draftCount > 1 ? 'e' : ''}` },
    review: { count: reviewCount, label: `${reviewCount} neue Events zum Prüfen` },
    messages: { count: unreadCount, label: `${unreadCount} ungelesene Nachrichten` },
    feedback: {
      count: isAdmin ? unreadFeedbackCount : 0,
      label: `${unreadFeedbackCount} ungelesenes Feedback`,
    },
    team: { count: teamUnreadCount, label: `${teamUnreadCount} neue Team-Hinweise` },
  };
  const formatCount = (n) => (n > 9 ? '9+' : n);

  const setTab = (tab) => {
    const next = new URLSearchParams(searchParams);
    if (tab === 'events') {
      next.delete('tab');
    } else {
      next.set('tab', tab);
    }
    setSearchParams(next, { replace: true });
  };

  return (
    <div className="admin-page">
      <SeoMeta title="Verwaltung" path="/admin" noindex />
      <header className="admin-page-header">
        <div>
          <h1>Verwaltung</h1>
          <p>Verwalte deine Events und Nachrichten</p>
        </div>
        {/* Also without a confirmed e-mail: the wizard asks for it only at the end. */}
        {!readOnly && (
          <Link to="/admin/new" className="btn btn-primary">
            <PlusCircle size={18} aria-hidden="true" />
            <span>Neues Event</span>
          </Link>
        )}
      </header>

      {/* The banners below are about the signed-in account: not in "Ansicht als …". */}
      {!readOnly && !canCreateEvents && <EmailVerificationBanner />}

      {/* Curated events waiting for this account's confirmed address (docs/event-import.md). */}
      {!readOnly && activeTab === 'events' && <ClaimableEventsBanner />}

      {!readOnly && hashEventId && (
        <EventStatusMismatchBanner key={hashEventId} eventId={hashEventId} />
      )}

      <div
        className="admin-page-tabs"
        role="tablist"
        aria-label="Verwaltungs-Bereiche"
        ref={tabsRef}
      >
        {TAB_GROUPS.map((group) => {
          const tabs = group.tabs.filter((t) => visibleTabs[t.id]);
          if (tabs.length === 0) return null;
          const isOpen = openGroup === group.id;
          const isActive = tabs.some((t) => t.id === activeTab);
          const groupCount = tabs.reduce((sum, t) => sum + (badges[t.id]?.count || 0), 0);
          return (
            <div key={group.id} className="admin-page-group">
              <button
                type="button"
                className={`admin-page-tab admin-page-group-toggle${isActive ? ' admin-page-tab--active' : ''}`}
                aria-haspopup="true"
                aria-expanded={isOpen}
                onClick={(e) => toggleGroup(group.id, e)}
                data-testid={`admin-group-${group.id}`}
              >
                <group.Icon size={16} aria-hidden="true" />
                <span>{group.label}</span>
                {groupCount > 0 && (
                  <span
                    className="admin-page-tab-badge"
                    data-testid={`admin-group-${group.id}-badge`}
                    aria-label={`${groupCount} Hinweise`}
                  >
                    {formatCount(groupCount)}
                  </span>
                )}
                <ChevronDown size={14} aria-hidden="true" />
              </button>
              {createPortal(
                <div
                  className="admin-page-group-menu"
                  data-testid={`admin-group-menu-${group.id}`}
                  hidden={!isOpen}
                  style={{ '--menu-top': `${menuPos.top}px`, '--menu-left': `${menuPos.left}px` }}
                >
                  {tabs.map((t) => {
                    const badge = badges[t.id];
                    return (
                      <button
                        key={t.id}
                        type="button"
                        role="tab"
                        aria-selected={activeTab === t.id}
                        aria-controls={`admin-tab-${t.id}`}
                        id={`admin-tab-${t.id}-btn`}
                        className={`admin-page-group-item${activeTab === t.id ? ' admin-page-group-item--active' : ''}`}
                        onClick={() => {
                          setOpenGroup(null);
                          if (t.id === 'theme' && !readOnly) navigate('/admin/theme-editor');
                          else setTab(t.id);
                        }}
                        data-testid={`admin-tab-${t.id}`}
                      >
                        <t.Icon size={16} aria-hidden="true" />
                        <span>{t.label}</span>
                        {badge && badge.count > 0 && (
                          <span
                            className="admin-page-tab-badge"
                            data-testid={`admin-tab-${t.id}-badge`}
                            aria-label={badge.label}
                          >
                            {formatCount(badge.count)}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>,
                document.body
              )}
            </div>
          );
        })}
      </div>

      {activeTab === 'loading' && <div className="loading-spinner"></div>}
      {activeTab === 'no-access' && (
        <NoAccess message="Diesen Bereich der Verwaltung kannst du mit deinem Konto nicht öffnen. Wenn du glaubst, dass das ein Fehler ist, melde dich bitte beim Team." />
      )}

      {Object.entries(PANELS).map(([id, Panel]) =>
        visibleTabs[id] ? (
          <div
            key={id}
            role="tabpanel"
            id={`admin-tab-${id}`}
            aria-labelledby={`admin-tab-${id}-btn`}
            hidden={activeTab !== id}
          >
            {activeTab === id &&
              (readOnly && !VIEW_AS_PANELS.has(id) ? <ViewAsUnavailable /> : <Panel />)}
          </div>
        ) : null
      )}
    </div>
  );
}
