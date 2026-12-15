import fs from 'fs';
import { PrismaClient } from '@prisma/client';

// Updates existing members with executive-officer details.
// Personal data (emails, phones) is NOT kept in git: it is read from
// data/members.private.json, which is gitignored. See
// data/members.example.json for the format. Each entry updates the member
// with that id; nothing is created or deleted.
const DATA_FILE = process.env.MEMBERS_DATA_FILE || 'data/members.private.json';

if (!fs.existsSync(DATA_FILE)) {
  console.error(`Missing ${DATA_FILE}. Copy data/members.example.json and fill in real values.`);
  process.exit(1);
}

const entries = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
const prisma = new PrismaClient();

async function run() {
  for (const { id, ...data } of entries) {
    await prisma.member.update({ where: { id }, data });
  }
  console.log(`Updated ${entries.length} members.`);
}
run().finally(() => prisma.$disconnect());
