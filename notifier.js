import { prisma } from './prisma.js';
import { getMailer, escapeHtml } from './mailer.js';

// Emails every opted-in member about a newly created event.
// One message per member, so recipients never see each other's addresses.
export async function notifyMembersOfNewEvent(eventParams) {
  try {
    console.log(`[Notifier] New event created: ${eventParams.title}. Preparing to notify members...`);

    const mailer = await getMailer();
    if (!mailer) {
      console.log('[Notifier] SKIPPED: email is not configured (Settings > Email Config).');
      return;
    }

    const members = await prisma.member.findMany({
      where: {
        receiveNotifications: true,
        AND: [{ email: { not: null } }, { email: { not: '' } }],
      },
    });

    if (members.length === 0) {
      console.log('[Notifier] No members found with valid emails who opted into notifications.');
      return;
    }

    const eventDate = new Date(eventParams.date).toLocaleString('en-US', {
      timeZone: 'Asia/Kathmandu',
      dateStyle: 'medium',
      timeStyle: 'short',
    });
    const e = {
      title: escapeHtml(eventParams.title),
      type: escapeHtml(eventParams.type),
      location: escapeHtml(eventParams.location),
      description: escapeHtml(eventParams.description),
    };
    const rsvp = /^https?:\/\//i.test(eventParams.rsvpLink || '') ? escapeHtml(eventParams.rsvpLink) : '';

    const html = `
        <h2>You are invited to an upcoming Rotaract Event!</h2>
        <p><strong>Event:</strong> ${e.title}</p>
        <p><strong>Date/Time:</strong> ${escapeHtml(eventDate)} (Nepal time)</p>
        <p><strong>Type:</strong> ${e.type}</p>
        ${e.location ? `<p><strong>Location:</strong> ${e.location}</p>` : ''}
        ${e.description ? `<p><strong>Description:</strong> ${e.description}</p>` : ''}
        ${rsvp ? `<p><strong>RSVP:</strong> <a href="${rsvp}">${rsvp}</a></p>` : ''}
        <br>
        <p>See you there!</p>
        <p><em>Rotaract Club of Kirtipur</em></p>
      `;

    let sent = 0;
    let failed = 0;
    for (const member of members) {
      try {
        await mailer.send({
          from: { name: 'Rotaract Club of Kirtipur', address: mailer.from },
          to: member.email,
          subject: `Upcoming Event: ${eventParams.title}`,
          html,
        });
        sent++;
      } catch (err) {
        failed++;
        console.error('[Notifier] Failed to send to member', member.id, err.message);
      }
    }
    console.log(`[Notifier] Event email sent to ${sent} of ${members.length} members (${failed} failed).`);
  } catch (error) {
    console.error('[Notifier] Error sending notifications:', error);
  }
}
