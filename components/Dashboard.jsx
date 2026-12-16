import React, { useState, useEffect } from 'react';
import { ApiClient } from 'adminjs';
import { Box, Icon, Loader } from '@adminjs/design-system';

const api = new ApiClient();
const ROOT = '/admin';

const COLORS = {
  cranberry: '#D91B5C',
  gold: '#F7A81B',
  blue: '#005B9F',
  green: '#16A34A',
  ink: '#111827',
  muted: '#6B7280',
  line: '#EEF0F3',
};

const card = {
  background: '#fff',
  borderRadius: 16,
  border: `1px solid ${COLORS.line}`,
  boxShadow: '0 1px 2px rgba(16,24,40,0.04), 0 4px 16px rgba(16,24,40,0.04)',
};

const fmtDate = (value, opts) =>
  new Date(value).toLocaleDateString('en-US', { timeZone: 'Asia/Kathmandu', ...opts });

const timeAgo = (value) => {
  const s = Math.round((Date.now() - new Date(value).getTime()) / 1000);
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d < 7) return `${d} d ago`;
  return fmtDate(value, { month: 'short', day: 'numeric', year: 'numeric' });
};

const greeting = () => {
  const hour = Number(new Date().toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: 'Asia/Kathmandu' }));
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
};

const SectionTitle = ({ children, action }) => (
  <Box style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
    <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600, color: COLORS.ink }}>{children}</h3>
    {action}
  </Box>
);

const TextLink = ({ href, children }) => (
  <a href={href} style={{ fontSize: 13, fontWeight: 600, color: COLORS.cranberry, textDecoration: 'none' }}>
    {children} →
  </a>
);

const StatCard = ({ label, value, icon, color, href, hint, highlight }) => (
  <a
    href={href}
    className="rk-lift"
    style={{
      ...card,
      padding: 20,
      display: 'flex',
      alignItems: 'center',
      gap: 16,
      textDecoration: 'none',
      ...(highlight ? { borderColor: color, boxShadow: `0 0 0 3px ${color}1A` } : {}),
    }}
  >
    <Box
      style={{
        width: 48, height: 48, borderRadius: 12, flexShrink: 0,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: `${color}14`,
      }}
    >
      <Icon icon={icon} color={color} size={22} />
    </Box>
    <Box style={{ minWidth: 0 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: COLORS.muted, textTransform: 'uppercase', letterSpacing: '0.06em' }}>{label}</div>
      <div style={{ fontSize: 28, fontWeight: 700, color: COLORS.ink, lineHeight: 1.2 }}>{value}</div>
      {hint && <div style={{ fontSize: 12, color: COLORS.muted, marginTop: 2 }}>{hint}</div>}
    </Box>
  </a>
);

const QuickAction = ({ href, icon, label, color }) => (
  <a
    href={href}
    className="rk-lift"
    style={{
      display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px',
      borderRadius: 12, border: `1px solid ${COLORS.line}`, background: '#fff',
      textDecoration: 'none', color: COLORS.ink, fontSize: 14, fontWeight: 500,
    }}
  >
    <Box style={{ width: 32, height: 32, borderRadius: 8, background: `${color}14`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
      <Icon icon={icon} color={color} size={16} />
    </Box>
    {label}
  </a>
);

const Empty = ({ icon, text }) => (
  <Box style={{ textAlign: 'center', padding: '28px 12px', color: COLORS.muted }}>
    <Icon icon={icon} size={28} color="#CBD5E1" />
    <div style={{ marginTop: 8, fontSize: 14 }}>{text}</div>
  </Box>
);

const Dashboard = () => {
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    api.getDashboard()
      .then((response) => setData(response.data))
      .catch((err) => {
        console.error('Failed to fetch dashboard data', err);
        setError(true);
      });
  }, []);

  if (error) {
    return (
      <Box p="xl" style={{ maxWidth: 1200, margin: '0 auto' }}>
        <Box style={{ ...card, padding: 24, color: COLORS.cranberry }}>
          The dashboard could not load. Refresh the page; if it keeps failing, check the server log.
        </Box>
      </Box>
    );
  }
  if (!data) return <Loader />;

  const messages = data.recentMessages || [];
  const events = data.upcomingEvents || [];
  const unread = data.messagesCount || 0;

  return (
    <Box className="rk-dashboard" style={{ maxWidth: 1200, margin: '0 auto', padding: '32px 24px 48px' }}>

      {/* Header */}
      <Box
        style={{
          background: 'linear-gradient(120deg, #D91B5C 0%, #A3123F 60%, #7A0D2F 100%)',
          color: '#fff', borderRadius: 20, padding: '28px 32px', marginBottom: 28,
          display: 'flex', flexWrap: 'wrap', gap: 20, alignItems: 'center', justifyContent: 'space-between',
          boxShadow: '0 12px 32px rgba(217,27,92,0.25)', position: 'relative', overflow: 'hidden',
        }}
      >
        <Box style={{ position: 'relative', flex: '1 1 380px', minWidth: 0 }}>
          <div style={{ fontSize: 13, opacity: 0.85, marginBottom: 6 }}>
            {fmtDate(new Date(), { weekday: 'long', month: 'long', day: 'numeric' })}
          </div>
          <h2 style={{ margin: 0, fontSize: 26, fontWeight: 700, color: '#fff' }}>{greeting()} 👋</h2>
          <p style={{ margin: '8px 0 0', fontSize: 15, opacity: 0.92, lineHeight: 1.5 }}>
            {unread > 0
              ? `You have ${unread} unread message${unread === 1 ? '' : 's'} waiting in the inbox.`
              : 'Your inbox is clear. Manage the website, events, members and emails from here.'}
          </p>
        </Box>
        <Box style={{ position: 'relative', display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {unread > 0 && (
            <a href={`${ROOT}/resources/ContactMessage?filters.isRead=false`} className="rk-btn rk-btn-light">
              <Icon icon="Inbox" size={16} /> Open inbox
            </a>
          )}
          <a href="/" target="_blank" rel="noopener noreferrer" className="rk-btn rk-btn-ghost">
            <Icon icon="ExternalLink" size={16} /> View live site
          </a>
        </Box>
      </Box>

      {/* Stats */}
      <Box style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16, marginBottom: 28 }}>
        <StatCard label="Members" value={data.membersCount} icon="Users" color={COLORS.cranberry}
          href={`${ROOT}/resources/Member`} hint={`${data.boardCount || 0} on the board`} />
        <StatCard label="Projects" value={data.projectsCount} icon="Briefcase" color={COLORS.blue}
          href={`${ROOT}/resources/Project`} hint="Shown on the homepage" />
        <StatCard label="Upcoming events" value={data.upcomingCount || 0} icon="Calendar" color={COLORS.green}
          href={`${ROOT}/resources/Event`} hint={`${data.eventsCount} in total`} />
        <StatCard label="Unread messages" value={unread} icon="Mail" color={COLORS.gold}
          href={`${ROOT}/resources/ContactMessage?filters.isRead=false`} hint="From the contact form" highlight={unread > 0} />
      </Box>

      {/* Main grid */}
      <Box className="rk-main">

        <Box style={{ ...card, padding: 24 }} className="rk-span">
          <SectionTitle action={messages.length > 0 && <TextLink href={`${ROOT}/resources/ContactMessage`}>View all</TextLink>}>
            Recent messages
          </SectionTitle>
          {messages.length === 0 ? (
            <Empty icon="Inbox" text="No messages yet. New contact form messages will show up here." />
          ) : (
            <Box style={{ display: 'flex', flexDirection: 'column' }}>
              {messages.map((msg) => (
                <a
                  key={msg.id}
                  href={`${ROOT}/resources/ContactMessage/records/${msg.id}/show`}
                  className="rk-row"
                  style={{ display: 'flex', gap: 12, padding: '14px 8px', borderTop: `1px solid ${COLORS.line}`, textDecoration: 'none', color: 'inherit' }}
                >
                  <Box style={{
                    width: 38, height: 38, borderRadius: '50%', flexShrink: 0,
                    background: msg.isRead ? '#F3F4F6' : `${COLORS.cranberry}14`,
                    color: msg.isRead ? COLORS.muted : COLORS.cranberry,
                    display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 14,
                  }}>
                    {String(msg.name || '?').trim().charAt(0).toUpperCase()}
                  </Box>
                  <Box style={{ minWidth: 0, flex: 1 }}>
                    <Box style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'baseline' }}>
                      <span style={{ fontWeight: msg.isRead ? 500 : 700, color: COLORS.ink, fontSize: 14, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {!msg.isRead && <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: COLORS.cranberry, marginRight: 8, verticalAlign: 'middle' }} />}
                        {msg.name}
                        <span style={{ fontWeight: 400, color: COLORS.muted, marginLeft: 8 }}>{msg.email}</span>
                      </span>
                      <span style={{ fontSize: 12, color: COLORS.muted, flexShrink: 0 }}>{timeAgo(msg.createdAt)}</span>
                    </Box>
                    <div style={{
                      fontSize: 13, color: '#4B5563', marginTop: 4, lineHeight: 1.5,
                      display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden',
                    }}>
                      {msg.message}
                    </div>
                  </Box>
                </a>
              ))}
            </Box>
          )}
        </Box>

        <Box style={{ ...card, padding: 24 }}>
          <SectionTitle action={<TextLink href={`${ROOT}/resources/Event`}>All events</TextLink>}>
            Upcoming events
          </SectionTitle>
          {events.length === 0 ? (
            <Box>
              <Empty icon="Calendar" text="Nothing scheduled. The website shows “No upcoming events”." />
              <Box style={{ textAlign: 'center' }}>
                <a href={`${ROOT}/resources/Event/actions/new`} className="rk-btn rk-btn-primary">
                  <Icon icon="Plus" size={16} /> Schedule an event
                </a>
              </Box>
            </Box>
          ) : (
            <Box style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {events.map((ev) => (
                <a key={ev.id} href={`${ROOT}/resources/Event/records/${ev.id}/show`} className="rk-row"
                  style={{ display: 'flex', gap: 12, alignItems: 'center', padding: 8, borderRadius: 12, textDecoration: 'none', color: 'inherit' }}>
                  <Box style={{ width: 48, flexShrink: 0, textAlign: 'center', borderRadius: 10, background: `${COLORS.cranberry}10`, padding: '6px 0' }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: COLORS.cranberry, textTransform: 'uppercase' }}>{fmtDate(ev.date, { month: 'short' })}</div>
                    <div style={{ fontSize: 18, fontWeight: 700, color: COLORS.ink, lineHeight: 1.1 }}>{fmtDate(ev.date, { day: 'numeric' })}</div>
                  </Box>
                  <Box style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: 14, color: COLORS.ink, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{ev.title}</div>
                    <div style={{ fontSize: 12, color: COLORS.muted }}>{[ev.type, ev.location].filter(Boolean).join(' · ')}</div>
                  </Box>
                </a>
              ))}
            </Box>
          )}
        </Box>

        <Box style={{ ...card, padding: 24 }}>
          <SectionTitle>Quick actions</SectionTitle>
          <Box style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
            <QuickAction href={`${ROOT}/resources/Event/actions/new`} icon="Calendar" label="Schedule event" color={COLORS.green} />
            <QuickAction href={`${ROOT}/resources/Project/actions/new`} icon="Briefcase" label="Add project" color={COLORS.blue} />
            <QuickAction href={`${ROOT}/resources/Member/actions/new`} icon="UserPlus" label="Add member" color={COLORS.cranberry} />
            <QuickAction href={`${ROOT}/resources/NoticePopup/actions/new`} icon="Bell" label="Post a notice" color={COLORS.gold} />
            <QuickAction href={`${ROOT}/resources/Testimonial/actions/new`} icon="MessageSquare" label="Add testimonial" color="#7C3AED" />
            <QuickAction href={`${ROOT}/resources/BulkEmail/actions/new`} icon="Send" label="Email members" color={COLORS.cranberry} />
          </Box>
          <div style={{ fontSize: 12, color: COLORS.muted, marginTop: 14 }}>
            Bulk emails reach {data.subscribersCount || 0} member{data.subscribersCount === 1 ? '' : 's'} with notifications on.
          </div>
        </Box>
      </Box>

      <div style={{ marginTop: 32, textAlign: 'center', fontSize: 12, color: COLORS.muted }}>
        Need help? Contact{' '}
        <a href="https://satishchandrakarki.com.np/" target="_blank" rel="noopener noreferrer" style={{ color: COLORS.cranberry }}>
          Satish Chandra Karki
        </a>.
      </div>
    </Box>
  );
};

export default Dashboard;
