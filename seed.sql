-- =====================================================================
-- HireLoop - Demo dataset (repeatable seed script)
--
-- Creates 3 demo companies, staff accounts, open/closed jobs, candidates,
-- applications across Kanban stages, interviews, scorecards and email logs.
--
-- SAFE TO RE-RUN in the same local demo database: existing rows are skipped.
-- This script does not delete existing records or update existing records.
-- To remove the demo dataset, use seed_demo_remove.sql (with confirmation).
--
-- Requires: schema.sql (v5 or later) already loaded into the database.
-- Run from the project folder in Windows PowerShell:
--   Get-Content .\seed.sql -Raw | docker exec -i hireloop_db psql -v ON_ERROR_STOP=1 -U hireloop_user -d hireloop
--
-- IMPORTANT: password_hash is a placeholder, NOT a working password hash.
-- Demo staff accounts cannot log in until the backend hash method is verified
-- and these values are replaced with compatible hashes.
-- All dates are relative to the moment you run the script (now()).
-- =====================================================================

\set ON_ERROR_STOP on

BEGIN;

-- Names reserved for this demo dataset. This temporary table is used to
-- restrict later inserts and the final summary to these three companies.
CREATE TEMP TABLE demo_companies (name TEXT PRIMARY KEY) ON COMMIT DROP;
INSERT INTO demo_companies (name) VALUES
  ('Cedar Tech'),
  ('Byblos Bay Hotels'),
  ('Hope Bridge NGO');

-- Base score of each interviewed candidate (used to generate scorecard ratings)
CREATE TEMP TABLE demo_scores (cand_email TEXT PRIMARY KEY, base INT, summary TEXT) ON COMMIT DROP;
INSERT INTO demo_scores (cand_email, base, summary) VALUES
  ('georges.abinader@example.com', 4, 'Strong candidate, recommend moving to an offer.'),
  ('yara.geagea@example.com',      4, 'Good technical level and clear communication.'),
  ('nour.elhage@example.com',      4, 'Excellent interview, strong team fit.'),
  ('fadi.chahine@example.com',     2, 'Technical level is below what the role needs.'),
  ('antoine.daou@example.com',     4, 'Very good with guests, calm under pressure.'),
  ('ziad.haddad@example.com',      3, 'Solid candidate with good availability.'),
  ('walid.salameh@example.com',    4, 'Experienced coordinator, clear plans.');

-- ---------------------------------------------------------------------
-- 1. Companies
-- ---------------------------------------------------------------------
-- These names are reserved for this local demo dataset. Avoid creating real
-- companies with the same names in the same development database.
INSERT INTO companies (name, industry)
SELECT v.name, v.industry
FROM (VALUES
  ('Cedar Tech',        'Software'),
  ('Byblos Bay Hotels', 'Hospitality'),
  ('Hope Bridge NGO',   'Non-profit')
) AS v(name, industry)
WHERE NOT EXISTS (SELECT 1 FROM companies c WHERE c.name = v.name);

-- ---------------------------------------------------------------------
-- 2. Staff accounts (manager / hr = recruiters, interviewers)
-- Placeholder hashes are intentional until backend authentication is confirmed.
-- ---------------------------------------------------------------------
INSERT INTO users (company_id, name, email, password_hash, role)
SELECT c.company_id, v.name, v.email, 'not-a-real-hash', v.role
FROM (VALUES
  ('Cedar Tech',        'Rana Haddad',   'rana.haddad@cedartech.example',      'manager'),
  ('Cedar Tech',        'Nadine Khoury', 'nadine.khoury@cedartech.example',    'hr'),
  ('Cedar Tech',        'Karim Saad',    'karim.saad@cedartech.example',       'interviewer'),
  ('Cedar Tech',        'Maya Nasr',     'maya.nasr@cedartech.example',        'interviewer'),
  ('Byblos Bay Hotels', 'Elie Farah',    'elie.farah@byblosbay.example',       'manager'),
  ('Byblos Bay Hotels', 'Joumana Aoun',  'joumana.aoun@byblosbay.example',     'hr'),
  ('Byblos Bay Hotels', 'Tony Rizk',     'tony.rizk@byblosbay.example',        'interviewer'),
  ('Byblos Bay Hotels', 'Lara Mansour',  'lara.mansour@byblosbay.example',     'interviewer'),
  ('Hope Bridge NGO',   'Samir Yazbeck', 'samir.yazbeck@hopebridge.example',   'manager'),
  ('Hope Bridge NGO',   'Dina Harb',     'dina.harb@hopebridge.example',       'interviewer')
) AS v(company, name, email, role)
JOIN companies c ON c.name = v.company
WHERE TRUE
ON CONFLICT DO NOTHING;

-- ---------------------------------------------------------------------
-- 3. Jobs (open and closed)
-- ---------------------------------------------------------------------
INSERT INTO jobs (company_id, created_by, title, description, requirements,
                  experience_level, location, employment_type, status)
SELECT c.company_id, u.user_id, v.title, v.description, v.requirements,
       v.level, v.location, v.etype, v.status
FROM (VALUES
  ('Cedar Tech', 'rana.haddad@cedartech.example', 'Backend Developer',
   'Build and maintain the REST APIs behind our client products.',
   'Python, SQL, REST APIs, Git', 'Mid-level', 'Beirut', 'Full-time', 'open'),
  ('Cedar Tech', 'rana.haddad@cedartech.example', 'Frontend Developer',
   'Build responsive web interfaces for our client products.',
   'React, TypeScript, HTML/CSS', 'Junior', 'Beirut (hybrid)', 'Full-time', 'open'),
  ('Cedar Tech', 'rana.haddad@cedartech.example', 'QA Engineer',
   'Test our releases and automate regression tests.',
   'Test automation, attention to detail', 'Mid-level', 'Beirut', 'Full-time', 'closed'),
  ('Byblos Bay Hotels', 'elie.farah@byblosbay.example', 'Front Desk Agent',
   'Welcome guests, manage check-in and check-out, and answer requests.',
   'Fluent Arabic and English; hotel experience is a plus', 'Entry-level', 'Byblos', 'Seasonal', 'open'),
  ('Byblos Bay Hotels', 'elie.farah@byblosbay.example', 'Seasonal Waiter',
   'Serve guests in the hotel restaurant during the summer season.',
   'Previous restaurant experience', 'Entry-level', 'Byblos', 'Seasonal', 'closed'),
  ('Hope Bridge NGO', 'samir.yazbeck@hopebridge.example', 'Project Coordinator',
   'Coordinate community education projects and report to donors.',
   'Project coordination experience; Arabic and English', 'Mid-level', 'Beirut', 'Full-time', 'open')
) AS v(company, creator_email, title, description, requirements, level, location, etype, status)
JOIN companies c ON c.name = v.company
JOIN users u ON u.company_id = c.company_id AND u.email = v.creator_email::citext
WHERE NOT EXISTS (SELECT 1 FROM jobs x WHERE x.company_id = c.company_id AND x.title = v.title);

-- ---------------------------------------------------------------------
-- 4. Pipeline stages (the Kanban columns) of each job
-- ---------------------------------------------------------------------
INSERT INTO job_stages (job_id, stage_name, stage_order)
SELECT j.job_id, s.stage_name, s.ord
FROM (VALUES
  ('Cedar Tech',        'Backend Developer',   ARRAY['Applied', 'Phone screen', 'Technical interview', 'Offer']),
  ('Cedar Tech',        'Frontend Developer',  ARRAY['Applied', 'Phone screen', 'Technical interview', 'Offer']),
  ('Cedar Tech',        'QA Engineer',         ARRAY['Applied', 'Phone screen', 'Technical interview', 'Offer']),
  ('Byblos Bay Hotels', 'Front Desk Agent',    ARRAY['Applied', 'Phone screen', 'On-site interview', 'Offer']),
  ('Byblos Bay Hotels', 'Seasonal Waiter',     ARRAY['Applied', 'Phone screen', 'On-site interview', 'Offer']),
  ('Hope Bridge NGO',   'Project Coordinator', ARRAY['Applied', 'Screening', 'Interview', 'Offer'])
) AS p(company, title, stages)
JOIN companies c ON c.name = p.company
JOIN jobs j ON j.company_id = c.company_id AND j.title = p.title
CROSS JOIN LATERAL unnest(p.stages) WITH ORDINALITY AS s(stage_name, ord)
WHERE TRUE
ON CONFLICT DO NOTHING;

-- ---------------------------------------------------------------------
-- 5. Competencies (each company's own library)
-- ---------------------------------------------------------------------
INSERT INTO competencies (company_id, name, description)
SELECT c.company_id, v.name, v.description
FROM (VALUES
  ('Cedar Tech', 'Problem solving',     'Breaks problems down and finds practical solutions'),
  ('Cedar Tech', 'Technical skills',    'Knows the tools and languages the role needs'),
  ('Cedar Tech', 'Communication',       'Explains ideas clearly to technical and non-technical people'),
  ('Cedar Tech', 'Teamwork',            'Collaborates and shares knowledge'),
  ('Cedar Tech', 'Attention to detail', 'Catches errors and checks work carefully'),
  ('Byblos Bay Hotels', 'Customer service', 'Welcoming, patient and helpful with guests'),
  ('Byblos Bay Hotels', 'Communication',    'Speaks clearly and listens to guests'),
  ('Byblos Bay Hotels', 'Teamwork',         'Works well with colleagues during busy shifts'),
  ('Byblos Bay Hotels', 'Reliability',      'Punctual and dependable'),
  ('Hope Bridge NGO', 'Communication',    'Communicates clearly with partners and beneficiaries'),
  ('Hope Bridge NGO', 'Project planning', 'Plans activities, budgets and deadlines'),
  ('Hope Bridge NGO', 'Teamwork',         'Works with volunteers and staff'),
  ('Hope Bridge NGO', 'Adaptability',     'Handles change in field conditions')
) AS v(company, name, description)
JOIN companies c ON c.name = v.company
WHERE TRUE
ON CONFLICT DO NOTHING;

-- ---------------------------------------------------------------------
-- 6. Scorecard of each job (4 competencies each; the 4-6 rule is an API rule)
-- ---------------------------------------------------------------------
INSERT INTO job_competencies (job_id, competency_id)
SELECT j.job_id, comp.competency_id
FROM (VALUES
  ('Cedar Tech',        'Backend Developer',   ARRAY['Problem solving', 'Technical skills', 'Communication', 'Teamwork']),
  ('Cedar Tech',        'Frontend Developer',  ARRAY['Problem solving', 'Technical skills', 'Communication', 'Teamwork']),
  ('Cedar Tech',        'QA Engineer',         ARRAY['Problem solving', 'Attention to detail', 'Communication', 'Teamwork']),
  ('Byblos Bay Hotels', 'Front Desk Agent',    ARRAY['Customer service', 'Communication', 'Teamwork', 'Reliability']),
  ('Byblos Bay Hotels', 'Seasonal Waiter',     ARRAY['Customer service', 'Communication', 'Teamwork', 'Reliability']),
  ('Hope Bridge NGO',   'Project Coordinator', ARRAY['Communication', 'Project planning', 'Teamwork', 'Adaptability'])
) AS p(company, title, comps)
JOIN companies c ON c.name = p.company
JOIN jobs j ON j.company_id = c.company_id AND j.title = p.title
CROSS JOIN LATERAL unnest(p.comps) AS cn(comp_name)
JOIN competencies comp ON comp.company_id = c.company_id AND comp.name = cn.comp_name
WHERE TRUE
ON CONFLICT DO NOTHING;

-- Same 1-5 rating scale for every competency of the demo jobs
INSERT INTO rating_scale_options (job_competency_id, rating_value, label)
SELECT jc.job_competency_id, s.val, s.label
FROM job_competencies jc
JOIN jobs j ON j.job_id = jc.job_id
JOIN companies c ON c.company_id = j.company_id
JOIN demo_companies d ON d.name = c.name
CROSS JOIN (VALUES
  (1, 'Poor'),
  (2, 'Below expectations'),
  (3, 'Meets expectations'),
  (4, 'Above expectations'),
  (5, 'Excellent')
) AS s(val, label)
WHERE TRUE
ON CONFLICT DO NOTHING;

-- ---------------------------------------------------------------------
-- 7. Screening questions
-- ---------------------------------------------------------------------
INSERT INTO screening_questions (job_id, question, is_required)
SELECT j.job_id, v.question, v.is_required
FROM (VALUES
  ('Cedar Tech', 'Backend Developer',  'How many years of professional experience do you have in this field?', TRUE),
  ('Cedar Tech', 'Backend Developer',  'Can you work on-site in Beirut at least 3 days a week?', TRUE),
  ('Cedar Tech', 'Frontend Developer', 'How many years of professional experience do you have in this field?', TRUE),
  ('Cedar Tech', 'Frontend Developer', 'Can you work on-site in Beirut at least 3 days a week?', TRUE),
  ('Cedar Tech', 'QA Engineer',        'How many years of professional experience do you have in this field?', TRUE),
  ('Cedar Tech', 'QA Engineer',        'Can you work on-site in Beirut at least 3 days a week?', TRUE),
  ('Byblos Bay Hotels', 'Front Desk Agent', 'Which languages do you speak fluently?', TRUE),
  ('Byblos Bay Hotels', 'Front Desk Agent', 'Are you available for evening and weekend shifts?', TRUE),
  ('Byblos Bay Hotels', 'Seasonal Waiter',  'Which languages do you speak fluently?', TRUE),
  ('Byblos Bay Hotels', 'Seasonal Waiter',  'Are you available for evening and weekend shifts?', TRUE),
  ('Hope Bridge NGO', 'Project Coordinator', 'Have you coordinated a project with a team before?', TRUE),
  ('Hope Bridge NGO', 'Project Coordinator', 'Are you willing to travel to field sites?', FALSE)
) AS v(company, title, question, is_required)
JOIN companies c ON c.name = v.company
JOIN jobs j ON j.company_id = c.company_id AND j.title = v.title
WHERE NOT EXISTS (SELECT 1 FROM screening_questions q WHERE q.job_id = j.job_id AND q.question = v.question);

-- ---------------------------------------------------------------------
-- 8. Candidates
-- ---------------------------------------------------------------------
INSERT INTO candidates (company_id, name, email, phone)
SELECT c.company_id, v.name, v.email, v.phone
FROM (VALUES
  ('Cedar Tech', 'Lina Mansour',     'lina.mansour@example.com',     '+961 70 100 001'),
  ('Cedar Tech', 'Omar Khalil',      'omar.khalil@example.com',      '+961 70 100 002'),
  ('Cedar Tech', 'Sara Daher',       'sara.daher@example.com',       '+961 70 100 003'),
  ('Cedar Tech', 'Georges Abi Nader','georges.abinader@example.com', '+961 70 100 004'),
  ('Cedar Tech', 'Hadi Fakhoury',    'hadi.fakhoury@example.com',    '+961 70 100 005'),
  ('Cedar Tech', 'Tamara Sleiman',   'tamara.sleiman@example.com',   '+961 70 100 006'),
  ('Cedar Tech', 'Rami Bou Saab',    'rami.bousaab@example.com',     '+961 70 100 007'),
  ('Cedar Tech', 'Yara Geagea',      'yara.geagea@example.com',      '+961 70 100 008'),
  ('Cedar Tech', 'Nour El Hage',     'nour.elhage@example.com',      '+961 70 100 009'),
  ('Cedar Tech', 'Fadi Chahine',     'fadi.chahine@example.com',     '+961 70 100 010'),
  ('Byblos Bay Hotels', 'Maria Tabet',    'maria.tabet@example.com',    '+961 70 100 011'),
  ('Byblos Bay Hotels', 'Charbel Moussa', 'charbel.moussa@example.com', '+961 70 100 012'),
  ('Byblos Bay Hotels', 'Rita Karam',     'rita.karam@example.com',     '+961 70 100 013'),
  ('Byblos Bay Hotels', 'Antoine Daou',   'antoine.daou@example.com',   '+961 70 100 014'),
  ('Byblos Bay Hotels', 'Ziad Haddad',    'ziad.haddad@example.com',    '+961 70 100 015'),
  ('Byblos Bay Hotels', 'Carla Nehme',    'carla.nehme@example.com',    '+961 70 100 016'),
  ('Hope Bridge NGO', 'Layal Hamdan',  'layal.hamdan@example.com',  '+961 70 100 017'),
  ('Hope Bridge NGO', 'Walid Salameh', 'walid.salameh@example.com', '+961 70 100 018'),
  ('Hope Bridge NGO', 'Hanan Itani',   'hanan.itani@example.com',   '+961 70 100 019')
) AS v(company, name, email, phone)
JOIN companies c ON c.name = v.company
WHERE TRUE
ON CONFLICT DO NOTHING;

-- ---------------------------------------------------------------------
-- 9. Applications, spread across the Kanban columns
--    days_ago = when the candidate applied; decided_after = days until the decision
-- ---------------------------------------------------------------------
INSERT INTO applications (company_id, candidate_id, job_id, current_stage_id, cv_file_path,
                          consent_given, consent_at, applied_at, status, final_decision,
                          decision_comment, decided_by, decided_at)
SELECT c.company_id, cand.candidate_id, j.job_id, st.stage_id,
       'cvs/demo/' || split_part(v.cand_email, '@', 1) || '.pdf',
       TRUE,
       now() - v.days_ago * interval '1 day',
       now() - v.days_ago * interval '1 day',
       v.status, v.decision, v.decision_comment, decider.user_id,
       now() - (v.days_ago - v.decided_after) * interval '1 day'
FROM (VALUES
  -- Cedar Tech / Backend Developer (open)
  ('Cedar Tech', 'Backend Developer', 'lina.mansour@example.com',      'Technical interview', 'active', NULL, NULL, NULL, 10, NULL),
  ('Cedar Tech', 'Backend Developer', 'omar.khalil@example.com',       'Applied',             'active', NULL, NULL, NULL,  2, NULL),
  ('Cedar Tech', 'Backend Developer', 'sara.daher@example.com',        'Phone screen',        'active', NULL, NULL, NULL,  6, NULL),
  ('Cedar Tech', 'Backend Developer', 'georges.abinader@example.com',  'Offer',               'active', NULL, NULL, NULL, 22, NULL),
  ('Cedar Tech', 'Backend Developer', 'hadi.fakhoury@example.com',     'Phone screen',        'closed', 'rejected', 'Not enough backend experience for this level.', 'rana.haddad@cedartech.example', 14, 4),
  -- Cedar Tech / Frontend Developer (open)
  ('Cedar Tech', 'Frontend Developer', 'lina.mansour@example.com',     'Applied',             'active', NULL, NULL, NULL,  1, NULL),
  ('Cedar Tech', 'Frontend Developer', 'tamara.sleiman@example.com',   'Applied',             'active', NULL, NULL, NULL,  3, NULL),
  ('Cedar Tech', 'Frontend Developer', 'rami.bousaab@example.com',     'Phone screen',        'active', NULL, NULL, NULL,  5, NULL),
  ('Cedar Tech', 'Frontend Developer', 'yara.geagea@example.com',      'Technical interview', 'active', NULL, NULL, NULL,  9, NULL),
  -- Cedar Tech / QA Engineer (closed)
  ('Cedar Tech', 'QA Engineer', 'nour.elhage@example.com',  'Offer',               'closed', 'hired',    'Excellent technical interview and strong team fit.', 'rana.haddad@cedartech.example', 40, 12),
  ('Cedar Tech', 'QA Engineer', 'fadi.chahine@example.com', 'Technical interview', 'closed', 'rejected', 'Technical level below what the role needs.',       'rana.haddad@cedartech.example', 38,  6),
  -- Byblos Bay Hotels / Front Desk Agent (open)
  ('Byblos Bay Hotels', 'Front Desk Agent', 'maria.tabet@example.com',    'Applied',           'active', NULL, NULL, NULL,  1, NULL),
  ('Byblos Bay Hotels', 'Front Desk Agent', 'charbel.moussa@example.com', 'Phone screen',      'active', NULL, NULL, NULL,  5, NULL),
  ('Byblos Bay Hotels', 'Front Desk Agent', 'rita.karam@example.com',     'On-site interview', 'active', NULL, NULL, NULL,  9, NULL),
  ('Byblos Bay Hotels', 'Front Desk Agent', 'antoine.daou@example.com',   'Offer',             'active', NULL, NULL, NULL, 16, NULL),
  -- Byblos Bay Hotels / Seasonal Waiter (closed)
  ('Byblos Bay Hotels', 'Seasonal Waiter', 'ziad.haddad@example.com', 'Offer',        'closed', 'hired',    'Great guest-service skills, available all season.', 'elie.farah@byblosbay.example', 45, 8),
  ('Byblos Bay Hotels', 'Seasonal Waiter', 'carla.nehme@example.com', 'Phone screen', 'closed', 'rejected', 'Not available for evening shifts.',              'elie.farah@byblosbay.example', 42, 4),
  -- Hope Bridge NGO / Project Coordinator (open)
  ('Hope Bridge NGO', 'Project Coordinator', 'layal.hamdan@example.com',  'Applied',   'active', NULL, NULL, NULL,  2, NULL),
  ('Hope Bridge NGO', 'Project Coordinator', 'hanan.itani@example.com',   'Screening', 'active', NULL, NULL, NULL,  6, NULL),
  ('Hope Bridge NGO', 'Project Coordinator', 'walid.salameh@example.com', 'Interview', 'active', NULL, NULL, NULL, 11, NULL)
) AS v(company, title, cand_email, stage, status, decision, decision_comment, decider_email, days_ago, decided_after)
JOIN companies c ON c.name = v.company
JOIN jobs j ON j.company_id = c.company_id AND j.title = v.title
JOIN candidates cand ON cand.company_id = c.company_id AND cand.email = v.cand_email::citext
JOIN job_stages st ON st.job_id = j.job_id AND st.stage_name = v.stage
LEFT JOIN users decider ON decider.company_id = c.company_id AND decider.email = v.decider_email::citext
WHERE TRUE
ON CONFLICT DO NOTHING;

-- Answers to the screening questions (varied but repeatable)
INSERT INTO application_answers (application_id, job_id, question_id, answer)
SELECT a.application_id, a.job_id, q.question_id,
       ans.options[1 + (a.application_id % array_length(ans.options, 1))]
FROM applications a
JOIN companies c ON c.company_id = a.company_id
JOIN demo_companies d ON d.name = c.name
JOIN screening_questions q ON q.job_id = a.job_id
JOIN (VALUES
  ('How many years of professional experience do you have in this field?',
     ARRAY['1 year', '2 years', '3 years', '4 years', '6 years']),
  ('Can you work on-site in Beirut at least 3 days a week?',
     ARRAY['Yes', 'Yes', 'Yes, with one remote day']),
  ('Which languages do you speak fluently?',
     ARRAY['Arabic, English and French', 'Arabic and English', 'Arabic, English and Armenian']),
  ('Are you available for evening and weekend shifts?',
     ARRAY['Yes', 'Yes, except Sundays', 'Yes']),
  ('Have you coordinated a project with a team before?',
     ARRAY['Yes, a 6-person volunteer team', 'Yes, two community projects', 'Yes, a youth education program']),
  ('Are you willing to travel to field sites?',
     ARRAY['Yes', 'Yes, within Lebanon', 'Yes, occasionally'])
) AS ans(question, options) ON ans.question = q.question
WHERE TRUE
ON CONFLICT DO NOTHING;

-- Stage history: the path from "Applied" to each application's current stage
INSERT INTO application_stage_history (application_id, job_id, from_stage_id, to_stage_id, moved_by, moved_at)
SELECT a.application_id, a.job_id, prev.stage_id, cur.stage_id,
       CASE WHEN cur.stage_order = 1 THEN NULL ELSE mover.user_id END,
       a.applied_at + (cur.stage_order - 1) * interval '2 days'
FROM applications a
JOIN companies c ON c.company_id = a.company_id
JOIN demo_companies d ON d.name = c.name
JOIN job_stages target ON target.stage_id = a.current_stage_id
JOIN job_stages cur ON cur.job_id = a.job_id AND cur.stage_order <= target.stage_order
LEFT JOIN job_stages prev ON prev.job_id = a.job_id AND prev.stage_order = cur.stage_order - 1
LEFT JOIN LATERAL (
  SELECT u.user_id
  FROM users u
  WHERE u.company_id = a.company_id AND u.role IN ('hr', 'manager')
  ORDER BY (u.role = 'hr') DESC, u.user_id
  LIMIT 1
) mover ON TRUE
WHERE NOT EXISTS (SELECT 1 FROM application_stage_history h WHERE h.application_id = a.application_id);

-- ---------------------------------------------------------------------
-- 10. Interviews and assigned interviewers
-- ---------------------------------------------------------------------
INSERT INTO interviews (application_id, job_id, stage_id, scheduled_at, location_or_link, status)
SELECT a.application_id, j.job_id, st.stage_id,
       now() + v.days_from_now * interval '1 day', v.location, v.status
FROM (VALUES
  ('Cedar Tech', 'Backend Developer',  'lina.mansour@example.com',     'Technical interview',   2, 'scheduled', 'https://meet.example.com/cedartech-lina'),
  ('Cedar Tech', 'Backend Developer',  'georges.abinader@example.com', 'Technical interview', -17, 'completed', 'https://meet.example.com/cedartech-georges'),
  ('Cedar Tech', 'Frontend Developer', 'yara.geagea@example.com',      'Technical interview',  -1, 'completed', 'https://meet.example.com/cedartech-yara'),
  ('Cedar Tech', 'QA Engineer',        'nour.elhage@example.com',      'Technical interview', -35, 'completed', 'https://meet.example.com/cedartech-nour'),
  ('Cedar Tech', 'QA Engineer',        'fadi.chahine@example.com',     'Technical interview', -33, 'completed', 'https://meet.example.com/cedartech-fadi'),
  ('Byblos Bay Hotels', 'Front Desk Agent', 'rita.karam@example.com',   'On-site interview',    3, 'scheduled', 'Byblos Bay Hotels - HR office'),
  ('Byblos Bay Hotels', 'Front Desk Agent', 'antoine.daou@example.com', 'On-site interview',  -11, 'completed', 'Byblos Bay Hotels - HR office'),
  ('Byblos Bay Hotels', 'Seasonal Waiter',  'ziad.haddad@example.com',  'On-site interview',  -40, 'completed', 'Byblos Bay Hotels - HR office'),
  ('Hope Bridge NGO', 'Project Coordinator', 'walid.salameh@example.com', 'Interview',         -1, 'completed', 'Hope Bridge NGO - main office')
) AS v(company, title, cand_email, stage, days_from_now, status, location)
JOIN companies c ON c.name = v.company
JOIN jobs j ON j.company_id = c.company_id AND j.title = v.title
JOIN candidates cand ON cand.company_id = c.company_id AND cand.email = v.cand_email::citext
JOIN applications a ON a.candidate_id = cand.candidate_id AND a.job_id = j.job_id
JOIN job_stages st ON st.job_id = j.job_id AND st.stage_name = v.stage
WHERE NOT EXISTS (
  SELECT 1 FROM interviews i WHERE i.application_id = a.application_id AND i.stage_id = st.stage_id
);

-- Every interviewer of the company is assigned to each demo interview
INSERT INTO interview_assignments (interview_id, user_id)
SELECT i.interview_id, u.user_id
FROM interviews i
JOIN applications a ON a.application_id = i.application_id
JOIN companies c ON c.company_id = a.company_id
JOIN demo_companies d ON d.name = c.name
JOIN users u ON u.company_id = a.company_id AND u.role = 'interviewer'
WHERE TRUE
ON CONFLICT DO NOTHING;

-- ---------------------------------------------------------------------
-- 11. Scorecards of the completed interviews
--     (Yara's interview: Karim submitted, Maya is still in draft, to show
--      that ratings stay hidden until each interviewer submits)
-- ---------------------------------------------------------------------
INSERT INTO scorecards (interview_id, interviewer_id, status, submitted_at, overall_comments)
SELECT s.interview_id, s.user_id,
       CASE WHEN s.is_draft THEN 'draft' ELSE 'submitted' END,
       CASE WHEN s.is_draft THEN NULL ELSE s.scheduled_at + interval '1 hour' END,
       CASE WHEN s.is_draft THEN NULL ELSE s.summary END
FROM (
  SELECT i.interview_id, ia.user_id, i.scheduled_at, b.summary,
         (u.email = 'maya.nasr@cedartech.example'
          AND cand.email = 'yara.geagea@example.com') AS is_draft
  FROM interviews i
  JOIN interview_assignments ia ON ia.interview_id = i.interview_id
  JOIN users u ON u.user_id = ia.user_id
  JOIN applications a ON a.application_id = i.application_id
  JOIN candidates cand ON cand.candidate_id = a.candidate_id
  JOIN demo_scores b ON b.cand_email = cand.email::text
  WHERE i.status = 'completed'
) s
WHERE TRUE
ON CONFLICT DO NOTHING;

-- One rating per competency for every submitted scorecard
INSERT INTO scorecard_ratings (scorecard_id, job_competency_id, rating, comment)
SELECT r.scorecard_id, r.job_competency_id, r.rating,
       CASE r.rating
         WHEN 5 THEN 'Outstanding'
         WHEN 4 THEN 'Strong'
         WHEN 3 THEN 'Solid'
         WHEN 2 THEN 'Needs improvement'
         ELSE 'Weak'
       END
FROM (
  SELECT s.scorecard_id, jc.job_competency_id,
         LEAST(5, GREATEST(1,
           b.base
           + ((ROW_NUMBER() OVER (PARTITION BY s.scorecard_id ORDER BY jc.job_competency_id)
               + ir.irank) % 3)::int
           - 1)) AS rating
  FROM scorecards s
  JOIN interviews i ON i.interview_id = s.interview_id
  JOIN applications a ON a.application_id = i.application_id
  JOIN candidates cand ON cand.candidate_id = a.candidate_id
  JOIN demo_scores b ON b.cand_email = cand.email::text
  JOIN job_competencies jc ON jc.job_id = a.job_id
  JOIN (
    SELECT user_id,
           ROW_NUMBER() OVER (PARTITION BY company_id ORDER BY user_id) AS irank
    FROM users
    WHERE role = 'interviewer'
  ) ir ON ir.user_id = s.interviewer_id
  WHERE s.status = 'submitted'
) r
WHERE TRUE
ON CONFLICT DO NOTHING;

-- ---------------------------------------------------------------------
-- 12. Email log (invitation, rejection, offer)
-- ---------------------------------------------------------------------
INSERT INTO communications (application_id, sent_by, message_type, subject, body, status, sent_at)
SELECT a.application_id, sender.user_id, 'invitation',
       'Interview invitation - ' || j.title,
       'Hi ' || split_part(cand.name, ' ', 1) || ', we would like to invite you to an interview for the '
         || j.title || ' position at ' || c.name || '. Please confirm the time that suits you.',
       'sent',
       LEAST(now(), i.scheduled_at) - interval '12 hours'
FROM interviews i
JOIN applications a ON a.application_id = i.application_id
JOIN candidates cand ON cand.candidate_id = a.candidate_id
JOIN jobs j ON j.job_id = a.job_id
JOIN companies c ON c.company_id = a.company_id
JOIN demo_companies d ON d.name = c.name
LEFT JOIN LATERAL (
  SELECT u.user_id FROM users u
  WHERE u.company_id = a.company_id AND u.role IN ('hr', 'manager')
  ORDER BY (u.role = 'hr') DESC, u.user_id
  LIMIT 1
) sender ON TRUE
WHERE NOT EXISTS (
  SELECT 1 FROM communications m
  WHERE m.application_id = a.application_id AND m.message_type = 'invitation'
);

INSERT INTO communications (application_id, sent_by, message_type, subject, body, status, sent_at)
SELECT a.application_id, sender.user_id, 'rejection',
       'Your application for ' || j.title,
       'Hi ' || split_part(cand.name, ' ', 1) || ', thank you for your interest in the '
         || j.title || ' position at ' || c.name
         || '. After careful consideration we will not be moving forward with your application. We wish you every success.',
       CASE WHEN cand.email = 'carla.nehme@example.com' THEN 'failed' ELSE 'sent' END,
       a.decided_at + interval '1 hour'
FROM applications a
JOIN candidates cand ON cand.candidate_id = a.candidate_id
JOIN jobs j ON j.job_id = a.job_id
JOIN companies c ON c.company_id = a.company_id
JOIN demo_companies d ON d.name = c.name
LEFT JOIN LATERAL (
  SELECT u.user_id FROM users u
  WHERE u.company_id = a.company_id AND u.role IN ('hr', 'manager')
  ORDER BY (u.role = 'hr') DESC, u.user_id
  LIMIT 1
) sender ON TRUE
WHERE a.final_decision = 'rejected'
  AND NOT EXISTS (
    SELECT 1 FROM communications m
    WHERE m.application_id = a.application_id AND m.message_type = 'rejection'
  );

INSERT INTO communications (application_id, sent_by, message_type, subject, body, status, sent_at)
SELECT a.application_id, sender.user_id, 'offer',
       'Job offer - ' || j.title,
       'Hi ' || split_part(cand.name, ' ', 1) || ', we are pleased to offer you the '
         || j.title || ' position at ' || c.name || '. Please reply to this email to confirm.',
       'sent',
       a.applied_at + interval '6 days' + interval '1 hour'
FROM applications a
JOIN candidates cand ON cand.candidate_id = a.candidate_id
JOIN jobs j ON j.job_id = a.job_id
JOIN companies c ON c.company_id = a.company_id
JOIN demo_companies d ON d.name = c.name
JOIN job_stages st ON st.stage_id = a.current_stage_id
LEFT JOIN LATERAL (
  SELECT u.user_id FROM users u
  WHERE u.company_id = a.company_id AND u.role IN ('hr', 'manager')
  ORDER BY (u.role = 'hr') DESC, u.user_id
  LIMIT 1
) sender ON TRUE
WHERE (a.final_decision = 'hired' OR st.stage_name = 'Offer')
  AND NOT EXISTS (
    SELECT 1 FROM communications m
    WHERE m.application_id = a.application_id AND m.message_type = 'offer'
  );

-- ---------------------------------------------------------------------
-- Summary of what exists now (printed when the script finishes)
-- ---------------------------------------------------------------------
SELECT c.name AS company,
       (SELECT count(*) FROM users u WHERE u.company_id = c.company_id) AS staff,
       (SELECT count(*) FROM jobs j WHERE j.company_id = c.company_id AND j.status = 'open') AS open_jobs,
       (SELECT count(*) FROM jobs j WHERE j.company_id = c.company_id AND j.status = 'closed') AS closed_jobs,
       (SELECT count(*) FROM candidates x WHERE x.company_id = c.company_id) AS candidates,
       (SELECT count(*) FROM applications a WHERE a.company_id = c.company_id) AS applications
FROM companies c
JOIN demo_companies d ON d.name = c.name
ORDER BY c.name;

COMMIT;
