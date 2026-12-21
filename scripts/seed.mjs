import { randomUUID } from 'node:crypto';
import { openDatabase, isoNow } from '../src/db.mjs';
import { encryptPrivate, privateEmailHash } from '../src/security.mjs';
try { process.loadEnvFile(); } catch {}

if (process.env.NODE_ENV === 'production') throw new Error('Fictional seed data is disabled in production.');
const db = openDatabase();
const now = isoNow();
const samples = [
  {
    slug:'the-map-in-my-grandmothers-drawer', title:'The Map in My Grandmother’s Drawer', category:'Family and identity',
    university:'Example University', country:'Ethiopia', application_year:2025, attribution:'Mimi',
    contributor_note:'A fictional sample created to demonstrate the reading layout. It is not a real applicant essay.',
    essay_text:'The map was folded into a small square and kept beneath a stack of old receipts. It had no legend, no scale, and no obvious reason to survive three house moves. But my grandmother unfolded it whenever somebody asked where our family began.\n\nShe traced the river with one finger, then the road that disappeared before the edge of the paper. I used to think the map was incomplete. Years later, I understood that it was a record of what she knew, not a promise that every road would stay where it was.\n\nWhen I started a community mapping project at school, I wanted to make something exact. I learned to ask better questions before drawing cleaner lines. The most useful information often came after the official interview had ended: a shortcut that flooded in June, a name for a place that never appeared on a sign, a story about why the market moved.\n\nI still like maps. I am simply less certain that a map is the same thing as a place.'
  },
  {
    slug:'a-small-experiment-in-patience', title:'A Small Experiment in Patience', category:'Academic interest',
    university:'Northbridge College (fictional)', country:'United States', application_year:2024, attribution:'Anonymous',
    contributor_note:'Fictional sample content for local testing only.',
    essay_text:'My first version of the experiment produced a beautiful graph and a completely wrong conclusion. I had measured the result I expected, not the result I had actually collected.\n\nI went back to the notebook. The units were inconsistent. Two measurements had been copied into the wrong column. A temperature reading had been taken before the sample stabilized. None of the errors was dramatic on its own. Together, they made the graph persuasive and useless.\n\nThe second attempt was slower. I wrote down what I would count as evidence before I started, asked a classmate to repeat the procedure, and kept the inconvenient measurements. The result was less elegant, but it taught me more.\n\nI used to think being good at science meant finding an answer quickly. Now I think it means becoming the sort of person who can recognize when an answer has not been earned.'
  },
  {
    slug:'the-last-chair-in-the-room', title:'The Last Chair in the Room', category:'Community and identity',
    university:'Fictional State University', country:'Kenya', application_year:2023, attribution:'K.',
    contributor_note:'A fictional example demonstrating anonymous-style short attribution.',
    essay_text:'At every club meeting, one chair stayed empty. It was not reserved. It was simply the chair nearest the door, and new students rarely chose it because they were unsure whether they were allowed to join.\n\nI began arriving early and moving that chair closer to the circle. Nothing else changed. I did not become more outgoing, and I did not make a speech about belonging. I just moved the chair.\n\nAfter a few weeks, the empty space stopped being empty. People came with questions, then opinions, then their own ideas for the next meeting. I learned that a welcoming group is not created by a slogan. It is created by small decisions that make participation feel possible.\n\nI still look for the chair near the door. I notice who is standing, who is waiting, and what a room might be communicating without saying a word.'
  }
];
const existing = db.prepare('SELECT COUNT(*) AS n FROM published_essays').get().n;
if (existing === 0) {
  for (const essay of samples) {
    const submissionId = randomUUID();
    const sampleEmail = `sample-${submissionId.slice(0,8)}@example.invalid`;
    const attributionType = essay.attribution === 'Anonymous' ? 'anonymous' : 'preferred_name';
    db.prepare(`INSERT INTO submissions (id,reference_code,status,title,category,essay_text,university,country,application_year,contributor_note,attribution_type,attribution_name,contact_email_enc,contact_email_hash,consent_version,consent_text,consent_at,guardian_consent_status,idempotency_key,created_at,updated_at)
      VALUES (?,?, 'published',?,?,?,?,?,?,?,?,?,?,?,?,?,?, 'not_required',?,?,?)`).run(submissionId,`SAMPLE-${submissionId.slice(0,8).toUpperCase()}`,encryptPrivate(essay.title),essay.category,encryptPrivate(essay.essay_text),encryptPrivate(essay.university),encryptPrivate(essay.country),essay.application_year,encryptPrivate(essay.contributor_note),attributionType,attributionType==='anonymous'?null:encryptPrivate(essay.attribution),encryptPrivate(sampleEmail),privateEmailHash(sampleEmail),'tes-sample-only','Fictional sample data. No real person or consent is represented.',now,`seed-${submissionId}`,now,now);
    db.prepare(`INSERT INTO published_essays (id,submission_id,slug,title,category,essay_text,university,country,application_year,attribution,contributor_note,visibility,published_at,created_at,updated_at)
      VALUES (?,? ,?,?,?,?,?,?,?,?,?,'published',?,?,?)`).run(randomUUID(),submissionId,essay.slug,essay.title,essay.category,essay.essay_text,essay.university,essay.country,essay.application_year,essay.attribution,essay.contributor_note,now,now,now);
  }
  console.log(`Seeded ${samples.length} fictional preview essays. They are clearly labelled as fictional.`);
} else console.log(`Skipped seed: database already contains ${existing} public essays.`);
db.close();
