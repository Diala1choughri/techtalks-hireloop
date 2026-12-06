-- ============================================================
-- HireLoop Demo Queries
-- Reusable queries for Sprint 3/4 walkthroughs
-- ============================================================

-- 1. Kanban Board: Backend Developer at Cedar Tech

SELECT
    ca.name AS candidate,
    ca.email,
    j.title AS job,
    js.stage_name AS current_stage,
    a.status AS application_status,
    a.applied_at
FROM applications a
JOIN candidates ca
    ON a.candidate_id = ca.candidate_id
    AND a.company_id = ca.company_id
JOIN jobs j
    ON a.job_id = j.job_id
JOIN job_stages js
    ON a.current_stage_id = js.stage_id
WHERE j.title = 'Backend Developer'
  AND a.company_id = (
      SELECT company_id
      FROM companies
      WHERE name = 'Cedar Tech'
  )
ORDER BY js.stage_order, ca.name;

-- ============================================================
-- 2. Application Stage History: Georges Abi Nader
-- ============================================================

SELECT
    ca.name AS candidate,
    j.title AS job,
    previous_stage.stage_name AS previous_stage,
    next_stage.stage_name AS new_stage,
    ash.moved_at
    
FROM application_stage_history ash
JOIN applications a
    ON ash.application_id = a.application_id
JOIN candidates ca
    ON a.candidate_id = ca.candidate_id
    AND a.company_id = ca.company_id
JOIN jobs j
    ON a.job_id = j.job_id
LEFT JOIN job_stages previous_stage
    ON ash.from_stage_id = previous_stage.stage_id
JOIN job_stages next_stage
    ON ash.to_stage_id = next_stage.stage_id
WHERE ca.name = 'Georges Abi Nader'
ORDER BY ash.moved_at;

-- ============================================================
-- 3. Submitted Scorecards: Georges Abi Nader
-- ============================================================

-- ============================================================
-- 3. Submitted Scorecards: Georges Abi Nader
-- ============================================================

SELECT
    ca.name AS candidate,
    u.name AS interviewer,
    sc.status AS scorecard_status,
    sc.submitted_at,
    sr.rating
FROM scorecards sc
JOIN interviews i
    ON sc.interview_id = i.interview_id
JOIN applications a
    ON i.application_id = a.application_id
JOIN candidates ca
    ON a.candidate_id = ca.candidate_id
    AND a.company_id = ca.company_id
JOIN users u
    ON sc.interviewer_id = u.user_id
LEFT JOIN scorecard_ratings sr
    ON sc.scorecard_id = sr.scorecard_id
WHERE ca.name = 'Georges Abi Nader'
  AND sc.status = 'submitted'
ORDER BY u.name;
-- ============================================================
-- 4. Submitted and Draft Scorecards: Yara Geagea
-- ============================================================

-- ============================================================
-- 4. Submitted and Draft Scorecards: Yara Geagea
-- ============================================================

SELECT
    ca.name AS candidate,
    u.name AS interviewer,
    sc.status AS scorecard_status,
    sc.submitted_at
FROM scorecards sc
JOIN interviews i
    ON sc.interview_id = i.interview_id
JOIN applications a
    ON i.application_id = a.application_id
JOIN candidates ca
    ON a.candidate_id = ca.candidate_id
    AND a.company_id = ca.company_id
JOIN users u
    ON sc.interviewer_id = u.user_id
WHERE ca.name = 'Yara Geagea'
ORDER BY u.name;

-- ============================================================
-- 5. Jobs and Application Statistics
-- ============================================================

SELECT
    c.name AS company,
    j.title AS job,
    j.status AS job_status,
    COUNT(a.application_id) AS total_applications,
    COUNT(a.application_id) FILTER (
        WHERE a.status = 'active'
    ) AS active_applications,
    COUNT(a.application_id) FILTER (
        WHERE a.status = 'closed'
    ) AS closed_applications
FROM jobs j
JOIN companies c
    ON j.company_id = c.company_id
LEFT JOIN applications a
    ON j.job_id = a.job_id
    AND j.company_id = a.company_id
GROUP BY c.name, j.title, j.status
ORDER BY c.name, j.title;
-- ============================================================
-- 6. Candidate Communication History
-- ============================================================

-- ============================================================
-- 6. Candidate Communication History
-- ============================================================

SELECT
    c.name AS company,
    ca.name AS candidate,
    comm.message_type,
    comm.subject,
    comm.status AS delivery_status,
    comm.sent_at
FROM communications comm
JOIN applications a
    ON comm.application_id = a.application_id
JOIN companies c
    ON a.company_id = c.company_id
JOIN candidates ca
    ON a.candidate_id = ca.candidate_id
    AND a.company_id = ca.company_id
ORDER BY comm.sent_at DESC;
-- ============================================================
-- 7. Company Data Isolation
-- ============================================================

SELECT
    c.name AS company,
    'Staff' AS record_type,
    u.name AS person_name,
    u.email
FROM users u
JOIN companies c
    ON u.company_id = c.company_id

UNION ALL

SELECT
    c.name AS company,
    'Candidate' AS record_type,
    ca.name AS person_name,
    ca.email
FROM candidates ca
JOIN companies c
    ON ca.company_id = c.company_id

ORDER BY company, record_type, person_name;