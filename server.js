import 'dotenv/config';
import * as url from 'url';
import crypto from 'crypto';
import express from 'express';
import session from 'express-session';
import AdminJS, { ComponentLoader } from 'adminjs';
import AdminJSExpress from '@adminjs/express';
import { Database, Resource } from '@adminjs/prisma';
import { Prisma } from '@prisma/client';
import { prisma } from './prisma.js';
import { notifyMembersOfNewEvent } from './notifier.js';
import { getMailer } from './mailer.js';
import { createRateLimiter } from './rateLimit.js';
import { createSessionStore } from './sessionStore.js';

// Admin credentials and the session secret must come from the environment.
// There are deliberately no fallbacks: a missing value stops the app.
const REQUIRED_ENV = ['ADMIN_EMAIL', 'ADMIN_PASSWORD', 'COOKIE_PASSWORD'];
const missingEnv = REQUIRED_ENV.filter((name) => !process.env[name] || !process.env[name].trim());
if (missingEnv.length) {
  console.error(`Refusing to start: missing required environment variable(s): ${missingEnv.join(', ')}.`);
  console.error('Set them in .env (local) or in the Render dashboard (production).');
  process.exit(1);
}

AdminJS.registerAdapter({
  Resource,
  Database,
});

const getModelByName = (name) => Prisma.dmmf.datamodel.models.find(m => m.name === name);

// Midnight at the start of today in Asia/Kathmandu (UTC+05:45, no daylight saving).
const startOfTodayInNepal = (now = new Date()) => {
  const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kathmandu' }).format(now); // YYYY-MM-DD
  return new Date(`${ymd}T00:00:00+05:45`);
};

// Never send the stored Gmail app password back to the browser.
const stripAppPassword = async (response) => {
  const records = response.records || (response.record ? [response.record] : []);
  for (const record of records) {
    if (record && record.params) delete record.params.appPassword;
  }
  return response;
};

const start = async () => {
  const app = express();

  // Render terminates TLS at its proxy: trust one hop so req.ip and req.secure are right.
  app.set('trust proxy', 1);

  // Basic security headers (no CSP yet: the page loads Google Translate and fonts).
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'SAMEORIGIN',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
    });
    next();
  });
  
  app.set('view engine', 'ejs');

  app.use(express.static('public'));

  

const __dirname = url.fileURLToPath(new URL('.', import.meta.url));
const componentLoader = new ComponentLoader();
const Components = {
    Dashboard: componentLoader.add('Dashboard', `${__dirname}components/Dashboard`)
};

  const admin = new AdminJS({
    
    componentLoader,
    dashboard: {
      component: Components.Dashboard,
      handler: async () => {
        const membersCount = await prisma.member.count();
        const projectsCount = await prisma.project.count();
        const eventsCount = await prisma.event.count();
        const messagesCount = await prisma.contactMessage.count({ where: { isRead: false } });
        const recentMessages = await prisma.contactMessage.findMany({
            take: 5,
            orderBy: { createdAt: 'desc' }
        });
        
        return { membersCount, projectsCount, eventsCount, messagesCount, recentMessages };
      }
    },

    resources: [
      {
        resource: { model: getModelByName('Project'), client: prisma },
        options: { navigation: { name: 'Content' } }
      },
      {
        resource: { model: getModelByName('Stat'), client: prisma },
        options: { navigation: { name: 'Content' } }
      },
      {
        resource: { model: getModelByName('Testimonial'), client: prisma },
        options: { navigation: { name: 'Content' } }
      },
      {
        resource: { model: getModelByName('Member'), client: prisma },
        options: { navigation: { name: 'Content' } }
      },
      {
        resource: { model: getModelByName('Event'), client: prisma },
        options: { 
          navigation: { name: 'Content' },
          actions: {
            new: {
              after: async (response, request, context) => {
                // If the event was successfully created via POST
                // record.errors is {} on success, so check that it is empty (it is never falsy).
                if (request.method === 'post' && response.record && !Object.keys(response.record.errors || {}).length) {
                   const newEvent = response.record.params;
                   // Trigger the notification system in the background
                   notifyMembersOfNewEvent(newEvent).catch(console.error);
                }
                return response;
              }
            }
          }
        }
      },
      {
        resource: { model: getModelByName('NoticePopup'), client: prisma },
        options: { navigation: { name: 'Content' } }
      },
      {
        resource: { model: getModelByName('ClubInfo'), client: prisma },
        options: { navigation: { name: 'Settings' } }
      },
      {
        resource: { model: getModelByName('GalleryCard'), client: prisma },
        options: { navigation: { name: 'Content' } }
      },
      {
        resource: { model: getModelByName('ContactMessage'), client: prisma },
        options: {
          navigation: { name: 'Communications' },
          properties: {
            message: { type: 'textarea', isVisible: { list: false, show: true, edit: false, filter: true } },
            name: { isVisible: { edit: false, list: true, show: true, filter: true } },
            email: { isVisible: { edit: false, list: true, show: true, filter: true } },
            createdAt: { isVisible: { edit: false, list: true, show: true, filter: true } }
          }
        }
      },
      {
        resource: { model: getModelByName('BulkEmail'), client: prisma },
        options: {
          navigation: { name: 'Communications' },
          properties: {
            body: { type: 'textarea' },
            sentTo: { isVisible: { edit: false, filter: true, list: true, show: true } },
            sentAt: { isVisible: { edit: false, filter: true, list: true, show: true } },
          },
          actions: {
            // A sent email is a record of what went out: it cannot be changed afterwards.
            edit: { isAccessible: false },
            new: {
              after: async (response, request, context) => {
                if (request.method === 'post' && response.record && !Object.keys(response.record.errors || {}).length) {
                  try {
                    const mailer = await getMailer();
                    if (!mailer) {
                      response.notice = { message: 'Saved, but NOT sent because EmailConfig is missing/incomplete.', type: 'error' };
                      return response;
                    }

                    const members = await prisma.member.findMany({
                      where: {
                        AND: [{ email: { not: null } }, { email: { not: '' } }],
                        receiveNotifications: true
                      }
                    });

                    let count = 0;
                    let failed = 0;
                    for (const member of members) {
                      try {
                        await mailer.send({
                          from: { name: 'Rotaract Club', address: mailer.from },
                          to: member.email,
                          subject: response.record.params.subject,
                          text: `Dear ${member.name},\n\n${response.record.params.body}\n\n--\nRotaract Club Admin System`
                        });
                        count++;
                      } catch (err) {
                        failed++;
                        console.error('Bulk email: failed to send to member', member.id, err.message);
                      }
                    }
                    
                    // Update the sentTo count in DB safely
                    const recordId = response.record.id || response.record.params.id;
                    if (recordId && !isNaN(parseInt(recordId))) {
                      try {
                        await prisma.bulkEmail.update({
                          where: { id: parseInt(recordId) },
                          data: { sentTo: count }
                        });
                      } catch (dbErr) {
                        console.error("Could not update BulkEmail record in DB (might not exist yet):", dbErr.message);
                      }
                    } else {
                      console.error("BulkEmail ID not found in response record!");
                    }
                    
                    response.record.params.sentTo = count;
                    response.notice = failed
                      ? { message: `Bulk email sent to ${count} of ${members.length} members; ${failed} failed (see server log).`, type: 'error' }
                      : { message: `Bulk email sent successfully to ${count} members!`, type: 'success' };
                  } catch (globalErr) {
                    console.error('Bulk Email Error:', globalErr);
                    response.notice = { message: 'Error sending emails: ' + globalErr.message, type: 'error' };
                  }
                }
                return response;
              }
            }
          }
        }
      },
      {
        resource: { model: getModelByName('EmailConfig'), client: prisma },
        options: {
          navigation: { name: 'Settings' },
          properties: {
            appPassword: {
              type: 'password',
              isVisible: { list: false, show: false, filter: false, edit: true },
              description: 'Leave blank when editing to keep the current app password.',
            },
          },
          actions: {
            list: { after: stripAppPassword },
            show: { after: stripAppPassword },
            new: { after: stripAppPassword },
            edit: {
              before: async (request) => {
                // A blank password field on edit means "keep the stored one".
                if (request.method === 'post' && request.payload && !request.payload.appPassword) {
                  delete request.payload.appPassword;
                }
                return request;
              },
              after: stripAppPassword,
            },
            sendTestEmail: {
              actionType: 'record',
              icon: 'Mail',
              handler: async (request, response, context) => {
                const { record } = context;
                const emailConfig = record.params;
                
                try {
                  const mailer = await getMailer(emailConfig);
                  if (!mailer) {
                    throw new Error('Email address and app password are both required.');
                  }

                  await mailer.send({
                    from: { name: 'Rotaract Admin System', address: mailer.from },
                    to: emailConfig.emailAddress,
                    subject: 'Test Email from Rotaract Kirtipur Admin Panel',
                    text: 'Congratulations! Your email connection is set up successfully.',
                  });

                  return stripAppPassword({
                    record: record.toJSON(context.currentAdmin),
                    notice: { message: 'Test email sent successfully! Please check your inbox.', type: 'success' },
                  });
                } catch (error) {
                  return stripAppPassword({
                    record: record.toJSON(context.currentAdmin),
                    notice: { message: 'Failed to send test email: ' + error.message, type: 'error' },
                  });
                }
              },
              component: false, // Prevents AdminJS from looking for a React component
            }
          }
        }
      },
      {
        resource: { model: getModelByName('FamilyClub'), client: prisma },
        options: { navigation: { name: 'Rotary Family' } }
      },
    ],
    branding: {
      companyName: 'Rotaract Kirtipur',
      logo: '/logo.png',
      favicon: '/logo.png',
      softwareBrothers: false,
      theme: {
        colors: {
          primary100: '#d91b5c',
          primary80: '#e54d80',
          primary60: '#ee779e',
          primary40: '#f5a3bd',
          primary20: '#fbd1dd',
          accent: '#f7a81b',
        }
      }
    },
    locale: {
      translations: {
        en: {
          labels: {
            Project: 'Project',
            Content: 'Content',
            Stat: 'Stat',
            Testimonial: 'Testimonial',
            Member: 'Member',
            Event: 'Event',
            NoticePopup: 'Notice Popup',
            ClubInfo: 'Club Info',
            Settings: 'Settings',
            GalleryCard: 'Gallery Card',
            BulkEmail: 'Bulk Email',
            Communications: 'Communications',
            EmailConfig: 'Email Config',
            FamilyClub: 'Family Club',
            'Rotary Family': 'Rotary Family',
            ContactMessage: 'Inbox (Contact Form)'
          },
          components: {
            Login: {
              welcomeMessage: 'Welcome to the Rotaract Club of Kirtipur Admin Panel. Securely manage your club\'s website, community projects, events, and members all in one place.'
            }
          }
        }
      }
    },
    assets: {
      styles: ['/admin-custom.css']
    },
    rootPath: '/admin',
  });

  // Compare fixed-length hashes so the check takes the same time whatever is typed.
  const sha256 = (value) => crypto.createHash('sha256').update(String(value ?? '')).digest();
  const safeEqual = (a, b) => crypto.timingSafeEqual(sha256(a), sha256(b));

  const sessionStore = await createSessionStore();

  const adminRouter = AdminJSExpress.buildAuthenticatedRouter(admin, {
    authenticate: async (email, password) => {
      const emailOk = safeEqual(email, process.env.ADMIN_EMAIL);
      const passwordOk = safeEqual(password, process.env.ADMIN_PASSWORD);
      if (emailOk && passwordOk) {
        // Only the email goes into the session: AdminJS sends this object to the browser.
        return { email: process.env.ADMIN_EMAIL };
      }
      return null;
    },
    cookieName: 'adminjs',
    cookiePassword: process.env.COOKIE_PASSWORD,
  }, null, {
    store: sessionStore.store,
    resave: false,
    saveUninitialized: false,
    secret: process.env.COOKIE_PASSWORD,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 12 * 60 * 60 * 1000, // admin sessions last 12 hours
    },
  });

  // Slow down password guessing: 10 login attempts per 15 minutes per IP.
  app.post(`${admin.options.rootPath}/login`, createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 10,
    message: 'Too many login attempts. Please wait 15 minutes and try again.',
  }));

  app.use(admin.options.rootPath, adminRouter);
  
  if (process.env.NODE_ENV !== 'production') {
    admin.watch();
  }

  // Body parsers go AFTER AdminJS router to avoid conflicts with express-formidable
  app.use(express.urlencoded({ extended: true }));
  app.use(express.json());

  // Main route
  
  const contactLimiter = createRateLimiter({
    windowMs: 10 * 60 * 1000,
    max: 5,
    message: 'Too many messages from your connection. Please try again in a few minutes.',
  });

  const EMAIL_RE = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/;
  const LIMITS = { name: 100, email: 254, message: 5000 };

  app.post('/api/contact', contactLimiter, async (req, res) => {
    const body = req.body || {};

    // Honeypot: a hidden field real visitors never fill in. Pretend success to bots.
    if (body.website) {
      return res.status(200).json({ success: true, message: 'Message sent successfully!' });
    }

    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim() : '';
    const message = typeof body.message === 'string' ? body.message.trim() : '';

    if (!name || !email || !message) {
      return res.status(400).json({ error: 'Please fill in your name, email and message.' });
    }
    if (name.length > LIMITS.name || email.length > LIMITS.email || message.length > LIMITS.message) {
      return res.status(400).json({ error: 'One of the fields is too long.' });
    }
    if (!EMAIL_RE.test(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }

    try {
      // Save message to database so admin has a permanent inbox
      await prisma.contactMessage.create({
        data: { name, email, message }
      });
    } catch (error) {
      console.error('Contact Form Error (saving message):', error);
      return res.status(500).json({ error: 'Failed to send message.' });
    }

    // The message is saved. An email problem must not make the visitor resubmit.
    try {
      const mailer = await getMailer();

      if (!mailer) {
        console.warn('Email system is not configured yet. Message saved to DB only.');
        return res.status(200).json({ success: true, message: 'Message saved successfully (Email not configured).' });
      }

      await mailer.send({
        from: { name: `${name} (website)`, address: mailer.from },
        replyTo: { name, address: email },
        to: mailer.from,
        subject: `New Contact Message from ${name}`,
        text: `You received a new message via the Rotaract Kirtipur website:\n\nName: ${name}\nEmail: ${email}\n\nMessage:\n${message}`,
      });
    } catch (error) {
      console.error('Contact Form Error (forwarding email; message is saved in the Inbox):', error.message);
    }

    res.status(200).json({ success: true, message: 'Message sent successfully!' });
  });

  app.get('/', async (req, res) => {
    try {
      // Independent queries: run them in parallel instead of one after another.
      const [projects, stats, testimonials, members, notices, clubInfos, events, galleryCards, familyClubs] = await Promise.all([
        prisma.project.findMany(),
        prisma.stat.findMany(),
        prisma.testimonial.findMany(),
        // Public page: never load members' personal email or phone.
        prisma.member.findMany({
          select: { id: true, name: true, role: true, image: true, isBoardMember: true, isExecutiveOfficer: true, vision: true },
        }),
        prisma.noticePopup.findMany({
          where: { isActive: true },
          orderBy: { order: 'asc' }
        }),
        prisma.clubInfo.findMany(),
        prisma.event.findMany({
          // Keep an event listed until the end of its day in Nepal time.
          where: { date: { gte: startOfTodayInNepal() } },
          orderBy: { date: 'asc' },
          take: 4
        }),
        prisma.galleryCard.findMany({
          orderBy: { order: 'asc' }
        }),
        prisma.familyClub.findMany(),
      ]);

      const defaultStats = [
        { key: 'Projects Completed', value: '215' },
        { key: 'Active Members', value: '25' },
        { key: 'Volunteer Hours', value: '25000' }
      ];
      
      const displayStats = stats.length > 0 ? stats : defaultStats;
      const clubInfo = clubInfos.length > 0 ? clubInfos[0] : null;
      
      res.render('index', { 
        projects, 
        stats: displayStats, 
        testimonials, 
        members,
        notices,
        clubInfo,
        events,
        galleryCards,
        familyClubs
      });
    } catch (error) {
      console.error(error);
      res.status(500).send('Internal Server Error');
    }
  });

  const port = process.env.PORT || 3000;
  const server = app.listen(port, () => {
    console.log(`AdminJS started on http://localhost:${port}${admin.options.rootPath}`);
    console.log(`Frontend started on http://localhost:${port}/`);
  });

  const shutdown = (signal) => {
    console.log(`${signal} received, shutting down.`);
    server.close(async () => {
      await sessionStore.close();
      await prisma.$disconnect().catch(() => {});
      process.exit(0);
    });
    // Do not hang forever if a request is stuck.
    setTimeout(() => process.exit(0), 10000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
};

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled promise rejection:', reason);
});

start().catch((err) => {
  console.error('Failed to start the server:', err);
  process.exit(1);
});
