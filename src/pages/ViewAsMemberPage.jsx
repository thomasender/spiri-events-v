import { useMemo } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import SeoMeta from '../components/SeoMeta';
import { MemberViewDetails, ViewAsBanner } from '../components/ViewAsMember';
import { ViewAsContext } from '../hooks/useViewAs';
import { useMemberView } from '../hooks/useMemberView';
import AdminPage from './AdminPage';

/**
 * /admin/ansicht/:uid (Super-Admins only, SuperAdminRoute in App.jsx):
 * "Ansicht als …", the Verwaltung of a member, read only. No identity switch:
 * the Super-Admin stays signed in; AdminPage and its tabs read the member's
 * events through ViewAsContext. Profile, favourites and Postfach metadata
 * come from adminGetMemberView, which also writes the Protokoll entry.
 * docs/view-as-member.md
 */
export default function ViewAsMemberPage() {
  const { uid } = useParams();
  const navigate = useNavigate();
  const { data, loading, error } = useMemberView(uid);
  const name = data?.profile?.displayName || data?.profile?.email || 'Mitglied';

  const viewAs = useMemo(
    () =>
      data
        ? {
            uid,
            role: data.staff?.role ?? null,
            regionIds: data.staff?.regionIds ?? [],
            displayName: name,
            readOnly: true,
          }
        : null,
    [data, uid, name]
  );

  const exit = () => navigate('/admin?tab=members');

  return (
    <>
      <SeoMeta title="Ansicht als Mitglied" path="/admin" noindex />
      <ViewAsBanner name={loading ? '…' : name} onExit={exit} />
      {loading && <div className="loading-spinner" data-testid="view-as-loading"></div>}
      {error && !loading && (
        <p className="view-as-state" role="alert" data-testid="view-as-error">
          Die Ansicht konnte nicht geladen werden. Bitte versuche es erneut.
        </p>
      )}
      {viewAs && (
        <ViewAsContext.Provider value={viewAs}>
          <MemberViewDetails data={data} />
          <AdminPage />
        </ViewAsContext.Provider>
      )}
    </>
  );
}
