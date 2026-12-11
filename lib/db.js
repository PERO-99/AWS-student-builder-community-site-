'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');

/**
 * Formats a Date into YYYY-MM-DD in Asia/Kolkata timezone.
 */
function toISTDate(dateObj = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(dateObj);
}

/**
 * Hashes a plaintext password using scrypt with a random 16-byte salt.
 */
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

/**
 * Verifies a plaintext password against a stored scrypt salt:hash string.
 */
function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, expectedHex] = storedHash.split(':');
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function hashToken(rawToken) {
  const secret = process.env.SESSION_SECRET || 'dev-fallback-secret';
  return crypto.createHmac('sha256', secret).update(rawToken).digest('hex');
}

const DEFAULT_VENUES = [
  {
    id: 'venue-auditorium',
    name: 'Main Auditorium',
    block: 'Block A · Ground Floor',
    capacity: 500,
    facilities: '4K Laser Projection, Dolby Audio, Live Stream Rig, AC',
    status: 'Available'
  },
  {
    id: 'venue-innovation-labs',
    name: 'Innovation Labs A & B',
    block: 'Innovation Block · Ground & 1st Floor',
    capacity: 180,
    facilities: 'High-speed Wi-Fi 6, 180 Workstations, Power Strips, Breakout Pods',
    status: 'Available'
  },
  {
    id: 'venue-seminar-hall',
    name: 'Central Seminar Hall',
    block: 'Academic Block B · 2nd Floor',
    capacity: 220,
    facilities: 'Smart Podium, Dual Displays, Conferencing Mic Array',
    status: 'Available'
  },
  {
    id: 'venue-coding-arena',
    name: 'Coding Arena (Lab 3)',
    block: 'CS Department · 2nd Floor',
    capacity: 120,
    facilities: '120 Linux/Windows Workstations, Gigabit LAN, Whiteboard Wall',
    status: 'Available'
  },
  {
    id: 'venue-amphitheatre',
    name: 'Open Air Amphitheatre',
    block: 'Central Campus Lawn',
    capacity: 800,
    facilities: 'Concert Stage, Truss Lighting, Acoustic Rig, Expo Stalls',
    status: 'Available'
  }
];

const DEFAULT_EVENTS = [
  {
    id: 'aws-community-day-2026',
    title: 'AWS Student Builder Community Day',
    category: 'Technical',
    organizer: 'AWS Cloud Club · Rungta',
    event_date: '2026-12-28',
    display_date: 'December 28, 2026',
    event_time: '8:30 AM – 6:00 PM',
    venue: 'Main Auditorium',
    capacity: 500,
    status: 'open',
    featured: 1,
    badge: 'Flagship Event',
    summary: 'Full-day campus cloud summit with hands-on AWS workshops, Amazon Bedrock labs, 90-minute build sprint, and demo night.',
    tracks: [
      'Generative AI & Amazon Bedrock',
      'Serverless on AWS',
      'Cloud Architecture Fundamentals',
      'DevOps & CI/CD',
      'Security in the Cloud',
      'Open Source & Community'
    ],
    image: 'https://kimi-web-img.moonshot.cn/img/rungta.ac.in/9d49594c1346046ca263a2e79669f2469e4b8e9e.webp'
  },
  {
    id: 'rungta-hackfest-2026',
    title: 'Rungta CodeSprint 24H Hackathon',
    category: 'Hackathon',
    organizer: 'ACM & Coding Club',
    event_date: '2027-01-16',
    display_date: 'January 16–17, 2027',
    event_time: '9:00 AM (24 Hours)',
    venue: 'Innovation Labs A & B',
    capacity: 180,
    status: 'open',
    featured: 1,
    badge: 'Prize Pool ₹1L',
    summary: 'Inter-college 24-hour product engineering hackathon. Build, ship, and pitch working prototypes to industry mentors.',
    tracks: ['FinTech & Web3', 'HealthTech & AI', 'Smart Campus Automation', 'Open Innovation'],
    image: 'assets/gallery/hackathon-campus.webp'
  },
  {
    id: 'genai-rag-bootcamp',
    title: 'Hands-on GenAI & RAG Bootcamp',
    category: 'Workshop',
    organizer: 'Dept. of CSE (AI & ML)',
    event_date: '2027-01-24',
    display_date: 'January 24, 2027',
    event_time: '10:00 AM – 4:00 PM',
    venue: 'Coding Arena (Lab 3)',
    capacity: 120,
    status: 'filling',
    featured: 0,
    badge: 'Lab Intensive',
    summary: 'Practical workshop covering embeddings, vector search, LangChain, and deploying retrieval-augmented chatbots on AWS.',
    tracks: ['LLM Foundations & Prompting', 'Vector DB & RAG Deployment'],
    image: 'https://kimi-web-img.moonshot.cn/img/rungta.ac.in/f94e5476be31c5ac5b9f9a711703a751cdd01599.webp'
  },
  {
    id: 'cyber-ctf-championship',
    title: 'Chhattisgarh CyberShield CTF',
    category: 'Hackathon',
    organizer: 'CyberSec Society · Rungta',
    event_date: '2027-02-06',
    display_date: 'February 6, 2027',
    event_time: '10:00 AM – 5:00 PM',
    venue: 'Central Seminar Hall',
    capacity: 200,
    status: 'open',
    featured: 0,
    badge: 'Jeopardy CTF',
    summary: 'Campus capture-the-flag competition testing web security, cloud IAM misconfigurations, forensics, and reverse engineering.',
    tracks: ['Web & Cloud Exploitation', 'Network Forensics', 'Cryptography & OSINT'],
    image: 'assets/gallery/hackathon-rungta.webp'
  },
  {
    id: 'cloud-careers-seminar',
    title: 'Industry Careers & Placement Summit',
    category: 'Seminar',
    organizer: 'Training & Placement Cell',
    event_date: '2027-02-14',
    display_date: 'February 14, 2027',
    event_time: '11:00 AM – 2:30 PM',
    venue: 'Central Seminar Hall',
    capacity: 220,
    status: 'open',
    featured: 0,
    badge: 'Placement Prep',
    summary: 'Resume reviews, cloud certification roadmaps, and mock system-design interviews with Rungta alumni and tech leads.',
    tracks: ['Cloud & DevOps Career Track', 'SDE & System Design Track'],
    image: 'assets/gallery/techfest-3.webp'
  },
  {
    id: 'vyom-cultural-expo',
    title: 'VYOM Annual Tech & Cultural Expo',
    category: 'Cultural',
    organizer: 'Student Cultural Council',
    event_date: '2027-03-07',
    display_date: 'March 7, 2027',
    event_time: '4:00 PM – 9:30 PM',
    venue: 'Open Air Amphitheatre',
    capacity: 800,
    status: 'upcoming',
    featured: 1,
    badge: 'Campus Fest',
    summary: 'Rungta University’s flagship evening celebrating student innovation stalls, robotics demos, startup pitches, and live music.',
    tracks: ['Robotics & Hardware Expo', 'Startup Demo Pitch', 'Cultural Night & Bands'],
    image: 'assets/gallery/vyom-main.webp'
  },
  {
    id: 'kiro-quest-2026',
    title: 'Kiro Quest: Spec-Driven Build Challenge',
    category: 'Technical',
    organizer: 'AWS Cloud Club & DevSoc',
    event_date: '2027-01-09',
    display_date: 'January 9, 2027',
    event_time: '10:00 AM – 4:00 PM',
    venue: 'Innovation Labs A & B',
    capacity: 160,
    status: 'open',
    featured: 1,
    badge: 'Build Quest',
    summary: 'Solve real campus problem statements using spec-driven engineering, agentic workflows, and rapid full-stack delivery.',
    tracks: ['Spec-Driven Architecture', 'Agentic Workflows', 'Rapid Full-Stack Build'],
    image: 'assets/gallery/techfest-2.webp'
  },
  {
    id: 'campus-treasure-hunt-2026',
    title: 'Rungta Campus Treasure Hunt',
    category: 'Campus',
    organizer: 'Student Activity Council',
    event_date: '2027-01-30',
    display_date: 'January 30, 2027',
    event_time: '2:00 PM – 5:30 PM',
    venue: 'Open Air Amphitheatre',
    capacity: 300,
    status: 'open',
    featured: 1,
    badge: 'Team Quest',
    summary: 'Decode campus ciphers, follow QR checkpoints across blocks, solve technical riddles, and race to the final vault.',
    tracks: ['Cipher Trail', 'QR Relay Challenge', 'Campus Sprint'],
    image: 'assets/gallery/techfest-1.webp'
  },
  {
    id: 'robo-arena-2026',
    title: 'RoboWar & Autonomous Line Follower',
    category: 'Competition',
    organizer: 'Robotics & Mechatronics Club',
    event_date: '2027-02-21',
    display_date: 'February 21, 2027',
    event_time: '10:00 AM – 5:00 PM',
    venue: 'Open Air Amphitheatre',
    capacity: 240,
    status: 'open',
    featured: 0,
    badge: 'Robotics',
    summary: 'Hardware showdown featuring high-speed autonomous line-following bots and custom radio-controlled combat arenas.',
    tracks: ['Autonomous Line Follower', 'RC Combat Arena'],
    image: 'assets/gallery/techfest-4.webp'
  },
  {
    id: 'pixelcraft-design-jam',
    title: 'PixelCraft UI & Product Design Jam',
    category: 'Workshop',
    organizer: 'Design & Media Guild',
    event_date: '2027-02-28',
    display_date: 'February 28, 2027',
    event_time: '11:00 AM – 4:00 PM',
    venue: 'Central Seminar Hall',
    capacity: 120,
    status: 'open',
    featured: 0,
    badge: 'Design Sprint',
    summary: 'Hands-on product design sprint covering typography, component systems, accessibility, and interactive Figma prototypes.',
    tracks: ['Design Systems', 'Interactive Prototyping'],
    image: 'assets/gallery/techfest-5.webp'
  }
];

const DEFAULT_SPEAKERS = [
  {
    id: 'spk-1',
    name: 'Rahul Sharma',
    role: 'Solutions Architect',
    org: 'Amazon Web Services',
    event_id: 'aws-community-day-2026',
    is_keynote: 1,
    bio: 'Leads cloud architecture strategy across India with 8+ years in distributed systems, serverless, and AI infrastructure.',
    tags: ['Future of Cloud', 'Serverless', 'AI Infra'],
    image: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&h=400&fit=crop&crop=face'
  },
  {
    id: 'spk-2',
    name: 'Priya Patel',
    role: 'Cloud Developer Advocate',
    org: 'AWS India',
    event_id: 'aws-community-day-2026',
    is_keynote: 0,
    bio: 'Leads AWS Student Programs across 50+ universities, focusing on serverless APIs and student developer tooling.',
    tags: ['Lambda', 'API Gateway'],
    image: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=400&h=400&fit=crop&crop=face'
  },
  {
    id: 'spk-3',
    name: 'Amit Verma',
    role: 'Student Builder Lead',
    org: 'AWS SBG Rungta',
    event_id: 'aws-community-day-2026',
    is_keynote: 0,
    bio: 'Founder of AWS SBG at Rungta University. Organized 20+ cloud workshops and mentored 500+ student builders.',
    tags: ['Community', 'Leadership'],
    image: 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=400&h=400&fit=crop&crop=face'
  },
  {
    id: 'spk-4',
    name: 'Sneha Gupta',
    role: 'ML Specialist',
    org: 'AWS AI/ML Team',
    event_id: 'genai-rag-bootcamp',
    is_keynote: 0,
    bio: 'Specializes in Amazon Bedrock, SageMaker, and production RAG pipelines for NLP and computer vision workloads.',
    tags: ['Bedrock', 'SageMaker', 'GenAI'],
    image: 'https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=400&h=400&fit=crop&crop=face'
  },
  {
    id: 'spk-5',
    name: 'Vikram Rao',
    role: 'Senior DevOps Engineer',
    org: 'AWS Partner Network',
    event_id: 'rungta-hackfest-2026',
    is_keynote: 0,
    bio: 'Expert in CI/CD pipelines, infrastructure as code, and container orchestration with ECS, EKS, and Terraform.',
    tags: ['DevOps', 'EKS', 'Terraform'],
    image: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=400&h=400&fit=crop&crop=face'
  },
  {
    id: 'spk-6',
    name: 'Ananya Reddy',
    role: 'Security Specialist',
    org: 'AWS Security Team',
    event_id: 'cyber-ctf-championship',
    is_keynote: 0,
    bio: 'Cloud security architect focusing on IAM least privilege, KMS encryption, and automated threat detection.',
    tags: ['Security', 'IAM', 'Compliance'],
    image: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=400&h=400&fit=crop&crop=face'
  },
  {
    id: 'spk-7',
    name: 'Dr. Meera Joshi',
    role: 'Faculty Event Dean, CS Dept',
    org: 'Rungta University',
    event_id: 'cloud-careers-seminar',
    is_keynote: 0,
    bio: 'Faculty coordinator for campus tech clubs and industry-integrated engineering programs at Rungta University.',
    tags: ['Faculty Lead', 'Education'],
    image: 'https://images.unsplash.com/photo-1573497019940-1c28c88b4f3e?w=400&h=400&fit=crop&crop=face'
  },
  {
    id: 'spk-8',
    name: 'Devansh Patil',
    role: 'Campus Event Lead',
    org: 'Rungta Student Council',
    event_id: 'vyom-cultural-expo',
    is_keynote: 0,
    bio: 'Coordinates campus-wide hackathons, AWS Cloud Club meetups, and the annual VYOM Tech & Cultural Expo.',
    tags: ['Organizer', 'Campus Lead'],
    image: 'https://images.unsplash.com/photo-1463453091185-61582044d556?w=400&h=400&fit=crop&crop=face'
  }
];

const DEFAULT_SCHEDULE = [
  { id: 'sch-1', event_id: 'aws-community-day-2026', track_type: 'main', slot_time: '08:30 AM', title: 'Check-in & Breakfast', speaker: 'Badge pickup, campus map, coffee at Innovation Labs atrium', tag: 'General' },
  { id: 'sch-2', event_id: 'aws-community-day-2026', track_type: 'main', slot_time: '09:30 AM', title: 'Opening Keynote: Future of Cloud', speaker: 'Rahul Sharma — Solutions Architect, AWS', tag: 'Keynote' },
  { id: 'sch-3', event_id: 'aws-community-day-2026', track_type: 'main', slot_time: '10:15 AM', title: 'Track Sessions I', speaker: 'Generative AI, Serverless, and Security in the Cloud', tag: 'Technical' },
  { id: 'sch-4', event_id: 'aws-community-day-2026', track_type: 'main', slot_time: '11:45 AM', title: 'Track Sessions II', speaker: 'Cloud Architecture, DevOps & CI/CD, and Open Source', tag: 'Technical' },
  { id: 'sch-5', event_id: 'aws-community-day-2026', track_type: 'main', slot_time: '01:00 PM', title: 'Lunch & Community Expo', speaker: 'Meet campus clubs and browse student project tables', tag: 'Break' },
  { id: 'sch-6', event_id: 'aws-community-day-2026', track_type: 'main', slot_time: '02:00 PM', title: 'Build Sprint', speaker: '90 minutes, teams of three, shipping one feature end-to-end', tag: 'Competition' },
  { id: 'sch-7', event_id: 'aws-community-day-2026', track_type: 'main', slot_time: '03:30 PM', title: 'Lightning Talks', speaker: 'Seven-minute live student project demos', tag: 'Community' },
  { id: 'sch-8', event_id: 'aws-community-day-2026', track_type: 'main', slot_time: '04:15 PM', title: 'Panel: Careers in Cloud', speaker: 'Alumni & Community Builders on portfolios and interviews', tag: 'Panel' },
  { id: 'sch-9', event_id: 'aws-community-day-2026', track_type: 'main', slot_time: '05:00 PM', title: 'Demo Night & Swag Distribution', speaker: 'Sprint teams demo live — certificates & swag handed out', tag: 'Closing' },
  { id: 'sch-10', event_id: 'aws-community-day-2026', track_type: 'workshop', slot_time: '10:30 AM', title: 'AWS Account Setup & IAM Basics', speaker: 'Hands-on beginner lab — Innovation Lab A', tag: 'Beginner' },
  { id: 'sch-11', event_id: 'aws-community-day-2026', track_type: 'workshop', slot_time: '12:00 PM', title: 'Deploy Your First EC2 Instance', speaker: 'Priya Patel — Cloud Developer Advocate, AWS India', tag: 'Beginner' },
  { id: 'sch-12', event_id: 'aws-community-day-2026', track_type: 'workshop', slot_time: '02:00 PM', title: 'S3 & CloudFront Static Hosting', speaker: 'Build and deploy a CDN-backed student portfolio', tag: 'Intermediate' },
  { id: 'sch-13', event_id: 'aws-community-day-2026', track_type: 'workshop', slot_time: '03:30 PM', title: 'DynamoDB & API Gateway Deep Dive', speaker: 'Vikram Rao — Full-stack serverless from scratch', tag: 'Advanced' },
  { id: 'sch-14', event_id: 'rungta-hackfest-2026', track_type: 'main', slot_time: '09:00 AM', title: 'Team Check-in & Problem Statements', speaker: 'Innovation Labs A & B — Mentor allocation', tag: 'Kickoff' },
  { id: 'sch-15', event_id: 'rungta-hackfest-2026', track_type: 'main', slot_time: '11:00 AM', title: 'Hacking Begins + Architecture Review', speaker: '24-hour sprint officially starts', tag: 'Sprint' },
  { id: 'sch-16', event_id: 'genai-rag-bootcamp', track_type: 'workshop', slot_time: '10:00 AM', title: 'Prompting & Embeddings Lab', speaker: 'Sneha Gupta — Coding Arena Lab 3', tag: 'Hands-On' },
  { id: 'sch-17', event_id: 'kiro-quest-2026', track_type: 'main', slot_time: '10:00 AM', title: 'Quest Briefing & Spec Design', speaker: 'AWS Cloud Club & DevSoc — Innovation Labs', tag: 'Briefing' },
  { id: 'sch-18', event_id: 'kiro-quest-2026', track_type: 'workshop', slot_time: '12:00 PM', title: 'Rapid Build & Live Judging', speaker: 'Ship working prototypes from specs in 3 hours', tag: 'Build' },
  { id: 'sch-19', event_id: 'campus-treasure-hunt-2026', track_type: 'main', slot_time: '02:00 PM', title: 'Team Registration & Clue Pack Distribution', speaker: 'Open Air Amphitheatre — Squads of 2–4', tag: 'Kickoff' },
  { id: 'sch-20', event_id: 'campus-treasure-hunt-2026', track_type: 'main', slot_time: '04:45 PM', title: 'Final Vault Unlock & Prize Ceremony', speaker: 'Central Lawn Stage', tag: 'Finale' }
];

const DEFAULT_ANNOUNCEMENT = {
  enabled: true,
  badge: 'CAMPUS NOTICE',
  text: 'Registrations are open for AWS Community Day, Kiro Quest, and Campus Treasure Hunt.',
  linkText: 'Register →',
  linkUrl: 'register.html'
};

function createDatabase(dbPathOverride) {
  const dbPath = path.resolve(dbPathOverride || process.env.DB_PATH || path.join(process.cwd(), 'data', 'rungta_events.db'));
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS venues (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      block TEXT NOT NULL,
      capacity INTEGER NOT NULL,
      facilities TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Available'
    );

    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      organizer TEXT NOT NULL,
      event_date TEXT NOT NULL,
      display_date TEXT NOT NULL,
      event_time TEXT NOT NULL,
      venue TEXT NOT NULL,
      capacity INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      featured INTEGER NOT NULL DEFAULT 0,
      badge TEXT NOT NULL DEFAULT '',
      summary TEXT NOT NULL DEFAULT '',
      tracks_json TEXT NOT NULL,
      image TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS registrations (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL,
      event_title TEXT NOT NULL,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      roll_no TEXT NOT NULL,
      department TEXT NOT NULL,
      college TEXT NOT NULL,
      year_of_study TEXT NOT NULL,
      track TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'confirmed',
      registered_date TEXT NOT NULL,
      registered_at TEXT NOT NULL,
      checked_in_at TEXT,
      FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_reg_unique_event_email
      ON registrations(event_id, LOWER(email))
      WHERE status != 'cancelled';

    CREATE INDEX IF NOT EXISTS idx_reg_date ON registrations(registered_date);
    CREATE INDEX IF NOT EXISTS idx_reg_status ON registrations(status);
    CREATE INDEX IF NOT EXISTS idx_reg_created ON registrations(registered_at);

    CREATE TABLE IF NOT EXISTS speakers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      role TEXT NOT NULL,
      org TEXT NOT NULL,
      event_id TEXT NOT NULL,
      is_keynote INTEGER NOT NULL DEFAULT 0,
      bio TEXT NOT NULL DEFAULT '',
      tags_json TEXT NOT NULL,
      image TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS schedule_slots (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL,
      track_type TEXT NOT NULL,
      slot_time TEXT NOT NULL,
      title TEXT NOT NULL,
      speaker TEXT NOT NULL,
      tag TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS admins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS admin_sessions (
      token_hash TEXT PRIMARY KEY,
      admin_id INTEGER NOT NULL,
      role TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (admin_id) REFERENCES admins(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS site_settings (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor TEXT NOT NULL,
      action TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS email_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      registration_id TEXT NOT NULL,
      recipient_email TEXT NOT NULL,
      subject TEXT NOT NULL,
      html_body TEXT NOT NULL,
      delivery_status TEXT NOT NULL,
      delivery_channel TEXT NOT NULL,
      provider_message TEXT NOT NULL DEFAULT '',
      sent_at TEXT NOT NULL,
      FOREIGN KEY (registration_id) REFERENCES registrations(id) ON DELETE CASCADE
    );
  `);

  function seedCatalogIfEmpty() {
    const venueCount = db.prepare('SELECT COUNT(*) AS c FROM venues').get().c;
    if (venueCount === 0) {
      const insV = db.prepare('INSERT INTO venues (id, name, block, capacity, facilities, status) VALUES (?, ?, ?, ?, ?, ?)');
      for (const v of DEFAULT_VENUES) {
        insV.run(v.id, v.name, v.block, v.capacity, v.facilities, v.status);
      }
    }

    const eventCount = db.prepare('SELECT COUNT(*) AS c FROM events').get().c;
    const v2Seeded = db.prepare("SELECT value_json FROM site_settings WHERE key = 'seeded_defaults_v2'").get();
    if (eventCount === 0 || !v2Seeded) {
      const nowIso = new Date().toISOString();
      const insE = db.prepare(`
        INSERT OR IGNORE INTO events (id, title, category, organizer, event_date, display_date, event_time, venue, capacity, status, featured, badge, summary, tracks_json, image, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const ev of DEFAULT_EVENTS) {
        insE.run(
          ev.id, ev.title, ev.category, ev.organizer, ev.event_date, ev.display_date,
          ev.event_time, ev.venue, ev.capacity, ev.status, ev.featured, ev.badge,
          ev.summary, JSON.stringify(ev.tracks), ev.image, nowIso
        );
      }
      db.prepare("INSERT OR REPLACE INTO site_settings (key, value_json) VALUES ('seeded_defaults_v2', 'true')").run();
    }

    const v3Gallery = db.prepare("SELECT value_json FROM site_settings WHERE key = 'seeded_gallery_v3'").get();
    if (!v3Gallery) {
      const updImg = db.prepare('UPDATE events SET image = ? WHERE id = ?');
      for (const ev of DEFAULT_EVENTS) {
        updImg.run(ev.image, ev.id);
      }
      db.prepare("INSERT OR REPLACE INTO site_settings (key, value_json) VALUES ('seeded_gallery_v3', 'true')").run();
    }

    const speakerCount = db.prepare('SELECT COUNT(*) AS c FROM speakers').get().c;
    if (speakerCount === 0) {
      const insS = db.prepare('INSERT INTO speakers (id, name, role, org, event_id, is_keynote, bio, tags_json, image) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
      for (const s of DEFAULT_SPEAKERS) {
        insS.run(s.id, s.name, s.role, s.org, s.event_id, s.is_keynote, s.bio, JSON.stringify(s.tags), s.image);
      }
    }

    const slotCount = db.prepare('SELECT COUNT(*) AS c FROM schedule_slots').get().c;
    if (slotCount === 0 || !v2Seeded) {
      const insSch = db.prepare('INSERT OR IGNORE INTO schedule_slots (id, event_id, track_type, slot_time, title, speaker, tag) VALUES (?, ?, ?, ?, ?, ?, ?)');
      for (const sl of DEFAULT_SCHEDULE) {
        insSch.run(sl.id, sl.event_id, sl.track_type, sl.slot_time, sl.title, sl.speaker, sl.tag);
      }
    }

    const annRow = db.prepare("SELECT value_json FROM site_settings WHERE key = 'announcement'").get();
    if (!annRow) {
      db.prepare("INSERT INTO site_settings (key, value_json) VALUES ('announcement', ?)").run(JSON.stringify(DEFAULT_ANNOUNCEMENT));
    }

    // Bootstrap admin accounts from environment variables if admins table is empty
    const adminCount = db.prepare('SELECT COUNT(*) AS c FROM admins').get().c;
    if (adminCount === 0) {
      const nowIso = new Date().toISOString();
      const adminEmail = (process.env.ADMIN_EMAIL || 'admin@rungta.ac.in').trim().toLowerCase();
      const adminPass = process.env.ADMIN_PASSWORD || 'Rungta@EventAdmin#2026';
      const adminName = process.env.ADMIN_NAME || 'Rungta Event Administrator';
      const insA = db.prepare('INSERT INTO admins (email, name, role, password_hash, created_at) VALUES (?, ?, ?, ?, ?)');
      insA.run(adminEmail, adminName, 'super_admin', hashPassword(adminPass), nowIso);

      if (process.env.COORDINATOR_EMAIL && process.env.COORDINATOR_PASSWORD) {
        insA.run(
          process.env.COORDINATOR_EMAIL.trim().toLowerCase(),
          process.env.COORDINATOR_NAME || 'Campus Desk Coordinator',
          'coordinator',
          hashPassword(process.env.COORDINATOR_PASSWORD),
          nowIso
        );
      }
    }
  }

  seedCatalogIfEmpty();

  function addAudit(actor, action, details = '') {
    db.prepare('INSERT INTO audit_logs (actor, action, details, created_at) VALUES (?, ?, ?, ?)').run(
      actor || 'System', action, details, new Date().toISOString()
    );
  }

  function mapEvent(row) {
    if (!row) return null;
    const regCount = db.prepare("SELECT COUNT(*) AS c FROM registrations WHERE event_id = ? AND status != 'cancelled'").get(row.id).c;
    return {
      id: row.id,
      title: row.title,
      category: row.category,
      organizer: row.organizer,
      date: row.event_date,
      displayDate: row.display_date,
      time: row.event_time,
      venue: row.venue,
      capacity: row.capacity,
      registeredCount: regCount,
      remainingSeats: Math.max(0, row.capacity - regCount),
      status: row.status,
      featured: Boolean(row.featured),
      badge: row.badge,
      summary: row.summary,
      tracks: JSON.parse(row.tracks_json || '[]'),
      image: row.image,
      createdAt: row.created_at
    };
  }

  function mapRegistration(row) {
    if (!row) return null;
    return {
      id: row.id,
      eventId: row.event_id,
      eventTitle: row.event_title,
      fullName: row.full_name,
      email: row.email,
      phone: row.phone,
      rollNo: row.roll_no,
      department: row.department,
      college: row.college,
      yearOfStudy: row.year_of_study,
      track: row.track,
      notes: row.notes,
      status: row.status,
      registeredDate: row.registered_date,
      registeredAt: row.registered_at,
      checkedInAt: row.checked_in_at
    };
  }

  function getPublicCatalog() {
    const events = db.prepare('SELECT * FROM events ORDER BY featured DESC, event_date ASC').all().map(mapEvent);
    const speakers = db.prepare('SELECT * FROM speakers').all().map(s => ({
      id: s.id,
      name: s.name,
      role: s.role,
      org: s.org,
      eventId: s.event_id,
      isKeynote: Boolean(s.is_keynote),
      bio: s.bio,
      tags: JSON.parse(s.tags_json || '[]'),
      image: s.image
    }));
    const venues = db.prepare('SELECT * FROM venues').all();
    const schedule = db.prepare('SELECT * FROM schedule_slots').all().map(s => ({
      id: s.id,
      eventId: s.event_id,
      trackType: s.track_type,
      time: s.slot_time,
      title: s.title,
      speaker: s.speaker,
      tag: s.tag
    }));
    const annRow = db.prepare("SELECT value_json FROM site_settings WHERE key = 'announcement'").get();
    const announcement = annRow ? JSON.parse(annRow.value_json) : DEFAULT_ANNOUNCEMENT;
    const activeRegs = db.prepare("SELECT COUNT(*) AS c FROM registrations WHERE status != 'cancelled'").get().c;
    const totalCapacity = events.reduce((sum, e) => sum + e.capacity, 0);
    const openEvents = events.filter(e => e.status === 'open' || e.status === 'filling').length;

    return {
      events,
      speakers,
      venues,
      schedule,
      announcement,
      stats: {
        totalEvents: events.length,
        openEvents,
        totalRegistrations: activeRegs,
        totalCapacity,
        totalSpeakers: speakers.length,
        totalVenues: venues.length
      }
    };
  }

  function createRegistration(input) {
    const evRow = db.prepare('SELECT * FROM events WHERE id = ?').get(input.eventId);
    if (!evRow) {
      const err = new Error('Selected campus event was not found.');
      err.statusCode = 404;
      throw err;
    }
    if (evRow.status === 'closed' || evRow.status === 'completed') {
      const err = new Error('Registrations are closed for this event.');
      err.statusCode = 400;
      throw err;
    }

    const dup = db.prepare("SELECT id FROM registrations WHERE event_id = ? AND LOWER(email) = LOWER(?) AND status != 'cancelled'").get(input.eventId, input.email);
    if (dup) {
      const err = new Error(`This email is already registered for "${evRow.title}" (Registration ID: ${dup.id}).`);
      err.statusCode = 409;
      throw err;
    }

    const activeCount = db.prepare("SELECT COUNT(*) AS c FROM registrations WHERE event_id = ? AND status != 'cancelled'").get(input.eventId).c;
    const allowedStatuses = new Set(['confirmed', 'pending', 'checked-in', 'waitlisted']);
    let status = input.status && allowedStatuses.has(input.status) ? input.status : null;
    if (!status) {
      status = activeCount >= evRow.capacity ? 'waitlisted' : 'confirmed';
    }

    const now = new Date();
    const registeredAt = now.toISOString();
    const registeredDate = toISTDate(now);
    const regId = 'RU-2026-' + crypto.randomBytes(3).toString('hex').toUpperCase();
    const checkedInAt = status === 'checked-in' ? registeredAt : null;

    db.prepare(`
      INSERT INTO registrations (
        id, event_id, event_title, full_name, email, phone, roll_no,
        department, college, year_of_study, track, notes, status,
        registered_date, registered_at, checked_in_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      regId, evRow.id, evRow.title, input.fullName, input.email.toLowerCase(),
      input.phone || '', input.rollNo, input.department, input.college,
      input.yearOfStudy, input.track, input.notes || '', status,
      registeredDate, registeredAt, checkedInAt
    );

    addAudit(input.actor || 'Public Portal', 'New Registration', `${regId} · ${input.fullName} → ${evRow.title}`);
    return mapRegistration(db.prepare('SELECT * FROM registrations WHERE id = ?').get(regId));
  }

  function verifyRegistration(queryStr) {
    const q = String(queryStr || '').trim();
    if (!q) return [];
    const rows = db.prepare(`
      SELECT * FROM registrations
      WHERE UPPER(id) = UPPER(?) OR LOWER(email) = LOWER(?)
      ORDER BY registered_at DESC
    `).all(q, q);
    return rows.map(mapRegistration);
  }

  function authenticateAdmin(email, password) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const admin = db.prepare('SELECT * FROM admins WHERE LOWER(email) = ?').get(cleanEmail);
    if (!admin || !verifyPassword(String(password || ''), admin.password_hash)) {
      return null;
    }
    // Purge expired sessions
    db.prepare('DELETE FROM admin_sessions WHERE expires_at <= ?').run(new Date().toISOString());

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashToken(rawToken);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 12 * 60 * 60 * 1000).toISOString(); // 12h session

    db.prepare('INSERT INTO admin_sessions (token_hash, admin_id, role, expires_at, created_at) VALUES (?, ?, ?, ?, ?)').run(
      tokenHash, admin.id, admin.role, expiresAt, now.toISOString()
    );
    addAudit(admin.email, 'Admin Login', `Role: ${admin.role}`);

    return {
      rawToken,
      expiresAt,
      admin: { id: admin.id, email: admin.email, name: admin.name, role: admin.role }
    };
  }

  function getSessionAdmin(rawToken) {
    if (!rawToken) return null;
    const tokenHash = hashToken(rawToken);
    const row = db.prepare(`
      SELECT s.expires_at, a.id, a.email, a.name, a.role
      FROM admin_sessions s
      JOIN admins a ON a.id = s.admin_id
      WHERE s.token_hash = ?
    `).get(tokenHash);
    if (!row) return null;
    if (new Date(row.expires_at).getTime() <= Date.now()) {
      db.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').run(tokenHash);
      return null;
    }
    return { id: row.id, email: row.email, name: row.name, role: row.role, expiresAt: row.expires_at };
  }

  function revokeSession(rawToken) {
    if (!rawToken) return;
    const tokenHash = hashToken(rawToken);
    const session = getSessionAdmin(rawToken);
    db.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').run(tokenHash);
    if (session) addAudit(session.email, 'Admin Logout', 'Session terminated');
  }

  function getAdminOverview() {
    const todayStr = toISTDate(new Date());
    const weekAgoStr = toISTDate(new Date(Date.now() - 6 * 86400000));
    const monthPrefix = todayStr.slice(0, 7); // YYYY-MM

    const total = db.prepare('SELECT COUNT(*) AS c FROM registrations').get().c;
    const today = db.prepare('SELECT COUNT(*) AS c FROM registrations WHERE registered_date = ?').get(todayStr).c;
    const thisWeek = db.prepare('SELECT COUNT(*) AS c FROM registrations WHERE registered_date >= ?').get(weekAgoStr).c;
    const thisMonth = db.prepare('SELECT COUNT(*) AS c FROM registrations WHERE substr(registered_date, 1, 7) = ?').get(monthPrefix).c;
    const pending = db.prepare("SELECT COUNT(*) AS c FROM registrations WHERE status IN ('pending', 'waitlisted')").get().c;
    const checkedIn = db.prepare("SELECT COUNT(*) AS c FROM registrations WHERE status = 'checked-in'").get().c;
    const confirmed = db.prepare("SELECT COUNT(*) AS c FROM registrations WHERE status = 'confirmed'").get().c;

    const latestRow = db.prepare('SELECT * FROM registrations ORDER BY registered_at DESC LIMIT 1').get();
    const events = db.prepare('SELECT * FROM events ORDER BY event_date ASC').all().map(mapEvent);
    const auditLogs = db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 12').all();

    return {
      kpis: {
        totalRegistrations: total,
        registrationsToday: today,
        registrationsThisWeek: thisWeek,
        registrationsThisMonth: thisMonth,
        pendingRegistrations: pending,
        checkedInCount: checkedIn,
        confirmedCount: confirmed,
        latestRegistration: latestRow ? mapRegistration(latestRow) : null
      },
      events,
      auditLogs,
      todayDate: todayStr
    };
  }

  function listRegistrations({ search = '', status = 'all', eventId = 'all', dateFrom = '', dateTo = '', sort = 'newest', page = 1, limit = 10 } = {}) {
    const where = [];
    const params = [];

    if (status && status !== 'all') {
      where.push('status = ?');
      params.push(status);
    }
    if (eventId && eventId !== 'all') {
      where.push('event_id = ?');
      params.push(eventId);
    }
    if (dateFrom) {
      where.push('registered_date >= ?');
      params.push(dateFrom);
    }
    if (dateTo) {
      where.push('registered_date <= ?');
      params.push(dateTo);
    }
    if (search && search.trim()) {
      const like = `%${search.trim().toLowerCase()}%`;
      where.push('(LOWER(id) LIKE ? OR LOWER(full_name) LIKE ? OR LOWER(email) LIKE ? OR LOWER(phone) LIKE ? OR LOWER(roll_no) LIKE ?)');
      params.push(like, like, like, like, like);
    }

    const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const orderSql = sort === 'oldest' ? 'ORDER BY registered_at ASC' : 'ORDER BY registered_at DESC';

    const totalCount = db.prepare(`SELECT COUNT(*) AS c FROM registrations ${whereSql}`).get(...params).c;
    const safeLimit = Math.min(100, Math.max(1, parseInt(limit, 10) || 10));
    const totalPages = Math.max(1, Math.ceil(totalCount / safeLimit));
    const safePage = Math.min(totalPages, Math.max(1, parseInt(page, 10) || 1));
    const offset = (safePage - 1) * safeLimit;

    const rows = db.prepare(`SELECT * FROM registrations ${whereSql} ${orderSql} LIMIT ? OFFSET ?`).all(...params, safeLimit, offset);
    return {
      items: rows.map(mapRegistration),
      pagination: {
        total: totalCount,
        page: safePage,
        limit: safeLimit,
        totalPages
      }
    };
  }

  function listAllFilteredRegistrationsForExport({ search = '', status = 'all', eventId = 'all', dateFrom = '', dateTo = '', sort = 'newest' } = {}) {
    const where = [];
    const params = [];
    if (status && status !== 'all') { where.push('status = ?'); params.push(status); }
    if (eventId && eventId !== 'all') { where.push('event_id = ?'); params.push(eventId); }
    if (dateFrom) { where.push('registered_date >= ?'); params.push(dateFrom); }
    if (dateTo) { where.push('registered_date <= ?'); params.push(dateTo); }
    if (search && search.trim()) {
      const like = `%${search.trim().toLowerCase()}%`;
      where.push('(LOWER(id) LIKE ? OR LOWER(full_name) LIKE ? OR LOWER(email) LIKE ? OR LOWER(phone) LIKE ? OR LOWER(roll_no) LIKE ?)');
      params.push(like, like, like, like, like);
    }
    const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const orderSql = sort === 'oldest' ? 'ORDER BY registered_at ASC' : 'ORDER BY registered_at DESC';
    return db.prepare(`SELECT * FROM registrations ${whereSql} ${orderSql}`).all(...params).map(mapRegistration);
  }

  function getRegistrationById(id) {
    const reg = mapRegistration(db.prepare('SELECT * FROM registrations WHERE id = ?').get(id));
    if (!reg) return null;
    const emailRow = db.prepare('SELECT id, recipient_email, subject, html_body, delivery_status, delivery_channel, provider_message, sent_at FROM email_logs WHERE registration_id = ? ORDER BY id DESC LIMIT 1').get(id);
    reg.emailLog = emailRow || null;
    return reg;
  }

  function recordEmailLog({ registrationId, recipientEmail, subject, htmlBody, deliveryStatus, deliveryChannel, providerMessage = '' }) {
    const sentAt = new Date().toISOString();
    db.prepare(`
      INSERT INTO email_logs (registration_id, recipient_email, subject, html_body, delivery_status, delivery_channel, provider_message, sent_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(registrationId, recipientEmail, subject, htmlBody, deliveryStatus, deliveryChannel, providerMessage, sentAt);
    return { registrationId, recipientEmail, subject, deliveryStatus, deliveryChannel, providerMessage, sentAt };
  }

  function getEmailLogByRegistrationId(registrationId) {
    return db.prepare('SELECT * FROM email_logs WHERE registration_id = ? ORDER BY id DESC LIMIT 1').get(registrationId) || null;
  }

  function updateRegistrationStatus(id, status, actor) {
    const allowed = new Set(['confirmed', 'pending', 'checked-in', 'waitlisted', 'cancelled']);
    if (!allowed.has(status)) {
      const err = new Error('Invalid registration status.');
      err.statusCode = 400;
      throw err;
    }
    const existing = db.prepare('SELECT * FROM registrations WHERE id = ?').get(id);
    if (!existing) return null;
    const checkedInAt = status === 'checked-in' ? new Date().toISOString() : (status === 'confirmed' ? null : existing.checked_in_at);
    db.prepare('UPDATE registrations SET status = ?, checked_in_at = ? WHERE id = ?').run(status, checkedInAt, id);
    addAudit(actor || 'Admin', 'Status Update', `${id} (${existing.full_name}) → ${status}`);
    return mapRegistration(db.prepare('SELECT * FROM registrations WHERE id = ?').get(id));
  }

  function deleteRegistration(id, actor) {
    const existing = db.prepare('SELECT * FROM registrations WHERE id = ?').get(id);
    if (!existing) return false;
    db.prepare('DELETE FROM registrations WHERE id = ?').run(id);
    addAudit(actor || 'Admin', 'Deleted Registration', `${id} (${existing.full_name})`);
    return true;
  }

  function getAnalytics() {
    // 1. Daily registrations (last 14 days from real DB counts)
    const dailyRows = db.prepare(`
      SELECT registered_date AS date, COUNT(*) AS count
      FROM registrations
      GROUP BY registered_date
      ORDER BY registered_date ASC
    `).all();

    const countByDate = new Map(dailyRows.map(r => [r.date, r.count]));
    const last14Days = [];
    for (let i = 13; i >= 0; i--) {
      const d = toISTDate(new Date(Date.now() - i * 86400000));
      last14Days.push({ date: d, count: countByDate.get(d) || 0 });
    }

    // 2. Cumulative growth over all recorded registration dates
    let cumulative = 0;
    const growthSeries = dailyRows.map(r => {
      cumulative += r.count;
      return { date: r.date, daily: r.count, total: cumulative };
    });

    // 3. Weekly trend (last 6 ISO/7-day buckets)
    const weeklyTrend = [];
    for (let w = 5; w >= 0; w--) {
      const end = toISTDate(new Date(Date.now() - w * 7 * 86400000));
      const start = toISTDate(new Date(Date.now() - (w * 7 + 6) * 86400000));
      const c = db.prepare('SELECT COUNT(*) AS c FROM registrations WHERE registered_date >= ? AND registered_date <= ?').get(start, end).c;
      weeklyTrend.push({ label: `${start.slice(5)}..${end.slice(5)}`, start, end, count: c });
    }

    // 4. Monthly trend
    const monthlyRows = db.prepare(`
      SELECT substr(registered_date, 1, 7) AS month, COUNT(*) AS count
      FROM registrations
      GROUP BY substr(registered_date, 1, 7)
      ORDER BY month ASC
      LIMIT 12
    `).all();

    // 5. Distribution by event
    const byEvent = db.prepare(`
      SELECT e.id, e.title, e.category, e.capacity,
             COUNT(CASE WHEN r.status != 'cancelled' THEN 1 END) AS count
      FROM events e
      LEFT JOIN registrations r ON r.event_id = e.id
      GROUP BY e.id
      ORDER BY count DESC, e.title ASC
    `).all();

    // 6. Distribution by status
    const byStatus = db.prepare(`
      SELECT status, COUNT(*) AS count
      FROM registrations
      GROUP BY status
      ORDER BY count DESC
    `).all();

    // 7. Distribution by department
    const byDepartment = db.prepare(`
      SELECT department, COUNT(*) AS count
      FROM registrations
      GROUP BY department
      ORDER BY count DESC
      LIMIT 8
    `).all();

    return {
      dailyActivity: last14Days,
      growthOverTime: growthSeries,
      weeklyTrends: weeklyTrend,
      monthlyTrends: monthlyRows,
      byEvent,
      byStatus,
      byDepartment
    };
  }

  function upsertEvent(ev, actor) {
    const id = ev.id && String(ev.id).trim()
      ? String(ev.id).trim().toLowerCase().replace(/[^a-z0-9-_]/g, '-')
      : 'evt-' + crypto.randomBytes(3).toString('hex');
    const existing = db.prepare('SELECT id, created_at FROM events WHERE id = ?').get(id);
    const tracksJson = JSON.stringify(Array.isArray(ev.tracks) ? ev.tracks : String(ev.tracks || '').split(',').map(s => s.trim()).filter(Boolean));
    const capacity = Math.max(10, parseInt(ev.capacity, 10) || 100);
    const featured = ev.featured ? 1 : 0;
    const nowIso = new Date().toISOString();

    if (existing) {
      db.prepare(`
        UPDATE events SET
          title = ?, category = ?, organizer = ?, event_date = ?, display_date = ?,
          event_time = ?, venue = ?, capacity = ?, status = ?, featured = ?,
          badge = ?, summary = ?, tracks_json = ?, image = ?
        WHERE id = ?
      `).run(
        ev.title, ev.category || 'Technical', ev.organizer || 'Rungta University',
        ev.date, ev.displayDate || ev.date, ev.time || '10:00 AM – 4:00 PM',
        ev.venue || 'Main Auditorium', capacity, ev.status || 'open', featured,
        ev.badge || ev.category || 'Campus Event', ev.summary || '', tracksJson,
        ev.image || 'https://kimi-web-img.moonshot.cn/img/rungta.ac.in/9d49594c1346046ca263a2e79669f2469e4b8e9e.webp',
        id
      );
      addAudit(actor || 'Admin', 'Updated Event', ev.title);
    } else {
      db.prepare(`
        INSERT INTO events (id, title, category, organizer, event_date, display_date, event_time, venue, capacity, status, featured, badge, summary, tracks_json, image, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id, ev.title, ev.category || 'Technical', ev.organizer || 'Rungta University',
        ev.date, ev.displayDate || ev.date, ev.time || '10:00 AM – 4:00 PM',
        ev.venue || 'Main Auditorium', capacity, ev.status || 'open', featured,
        ev.badge || ev.category || 'Campus Event', ev.summary || '', tracksJson,
        ev.image || 'https://kimi-web-img.moonshot.cn/img/rungta.ac.in/9d49594c1346046ca263a2e79669f2469e4b8e9e.webp',
        nowIso
      );
      addAudit(actor || 'Admin', 'Created Event', ev.title);
    }
    return mapEvent(db.prepare('SELECT * FROM events WHERE id = ?').get(id));
  }

  function deleteEvent(id, actor) {
    const existing = db.prepare('SELECT title FROM events WHERE id = ?').get(id);
    if (!existing) return false;
    db.prepare('DELETE FROM events WHERE id = ?').run(id);
    addAudit(actor || 'Admin', 'Deleted Event', existing.title);
    return true;
  }

  function upsertSpeaker(sp, actor) {
    const id = sp.id && String(sp.id).trim() ? String(sp.id).trim() : 'spk-' + crypto.randomBytes(3).toString('hex');
    const existing = db.prepare('SELECT id FROM speakers WHERE id = ?').get(id);
    const tagsJson = JSON.stringify(Array.isArray(sp.tags) ? sp.tags : String(sp.tags || '').split(',').map(s => s.trim()).filter(Boolean));
    const isKeynote = sp.isKeynote ? 1 : 0;
    const img = sp.image || 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&h=400&fit=crop&crop=face';

    if (existing) {
      db.prepare('UPDATE speakers SET name = ?, role = ?, org = ?, event_id = ?, is_keynote = ?, bio = ?, tags_json = ?, image = ? WHERE id = ?')
        .run(sp.name, sp.role, sp.org, sp.eventId || '', isKeynote, sp.bio || '', tagsJson, img, id);
    } else {
      db.prepare('INSERT INTO speakers (id, name, role, org, event_id, is_keynote, bio, tags_json, image) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(id, sp.name, sp.role, sp.org, sp.eventId || '', isKeynote, sp.bio || '', tagsJson, img);
    }
    addAudit(actor || 'Admin', existing ? 'Updated Speaker' : 'Added Speaker', sp.name);
    return db.prepare('SELECT * FROM speakers WHERE id = ?').get(id);
  }

  function deleteSpeaker(id, actor) {
    const existing = db.prepare('SELECT name FROM speakers WHERE id = ?').get(id);
    if (!existing) return false;
    db.prepare('DELETE FROM speakers WHERE id = ?').run(id);
    addAudit(actor || 'Admin', 'Deleted Speaker', existing.name);
    return true;
  }

  function upsertVenue(v, actor) {
    const id = v.id && String(v.id).trim() ? String(v.id).trim() : 'venue-' + crypto.randomBytes(3).toString('hex');
    const existing = db.prepare('SELECT id FROM venues WHERE id = ?').get(id);
    const cap = Math.max(10, parseInt(v.capacity, 10) || 100);
    if (existing) {
      db.prepare('UPDATE venues SET name = ?, block = ?, capacity = ?, facilities = ?, status = ? WHERE id = ?')
        .run(v.name, v.block, cap, v.facilities || '', v.status || 'Available', id);
    } else {
      db.prepare('INSERT INTO venues (id, name, block, capacity, facilities, status) VALUES (?, ?, ?, ?, ?, ?)')
        .run(id, v.name, v.block, cap, v.facilities || '', v.status || 'Available');
    }
    addAudit(actor || 'Admin', existing ? 'Updated Venue' : 'Added Venue', v.name);
    return db.prepare('SELECT * FROM venues WHERE id = ?').get(id);
  }

  function deleteVenue(id, actor) {
    const existing = db.prepare('SELECT name FROM venues WHERE id = ?').get(id);
    if (!existing) return false;
    db.prepare('DELETE FROM venues WHERE id = ?').run(id);
    addAudit(actor || 'Admin', 'Deleted Venue', existing.name);
    return true;
  }

  function updateAnnouncement(ann, actor) {
    const payload = {
      enabled: Boolean(ann.enabled),
      badge: String(ann.badge || 'CAMPUS NOTICE').trim(),
      text: String(ann.text || '').trim(),
      linkText: String(ann.linkText || 'Register Free →').trim(),
      linkUrl: String(ann.linkUrl || 'register.html').trim()
    };
    db.prepare("INSERT OR REPLACE INTO site_settings (key, value_json) VALUES ('announcement', ?)").run(JSON.stringify(payload));
    addAudit(actor || 'Admin', 'Updated Announcement', payload.enabled ? 'Enabled' : 'Disabled');
    return payload;
  }

  return {
    db,
    dbPath,
    toISTDate,
    getPublicCatalog,
    createRegistration,
    verifyRegistration,
    authenticateAdmin,
    getSessionAdmin,
    revokeSession,
    getAdminOverview,
    listRegistrations,
    listAllFilteredRegistrationsForExport,
    getRegistrationById,
    recordEmailLog,
    getEmailLogByRegistrationId,
    updateRegistrationStatus,
    deleteRegistration,
    getAnalytics,
    upsertEvent,
    deleteEvent,
    upsertSpeaker,
    deleteSpeaker,
    upsertVenue,
    deleteVenue,
    updateAnnouncement
  };
}

module.exports = { createDatabase, hashPassword, verifyPassword };
