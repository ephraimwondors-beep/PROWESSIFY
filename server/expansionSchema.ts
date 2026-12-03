import type { DatabaseSync } from "node:sqlite";
import { nowIso } from "./db.ts";

export function initializePhase2To7Schema(db: DatabaseSync): void {
  db.exec(`
-- PHASE 2: PRACTICAL INTELLIGENCE (F07-F10, F21-F30)
CREATE TABLE IF NOT EXISTS math_workspace_sessions (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  subject TEXT NOT NULL,
  topic_title TEXT NOT NULL,
  equation_or_expression TEXT NOT NULL,
  steps_shown_json TEXT NOT NULL DEFAULT '[]',
  final_expression TEXT NOT NULL,
  graph_formula TEXT DEFAULT '',
  step_validation_notes_json TEXT NOT NULL DEFAULT '[]',
  rule_mastery_pct INTEGER NOT NULL DEFAULT 0,
  educator_feedback TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS reading_lab_attempts (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  passage_key TEXT NOT NULL,
  passage_title TEXT NOT NULL,
  genre TEXT NOT NULL,
  annotations_json TEXT NOT NULL DEFAULT '[]',
  vocabulary_notes_json TEXT NOT NULL DEFAULT '[]',
  comprehension_answer TEXT NOT NULL,
  inference_answer TEXT NOT NULL,
  rubric_score_pct INTEGER NOT NULL DEFAULT 0,
  feedback_summary TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS writing_lab_drafts (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  prompt_title TEXT NOT NULL,
  genre TEXT NOT NULL,
  draft_number INTEGER NOT NULL DEFAULT 1,
  parent_draft_id TEXT DEFAULT '',
  independent_no_ai_mode INTEGER NOT NULL DEFAULT 1,
  content_text TEXT NOT NULL,
  word_count INTEGER NOT NULL DEFAULT 0,
  structure_notes TEXT DEFAULT '',
  educator_rubric_score INTEGER,
  educator_feedback TEXT DEFAULT '',
  saved_to_library INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS scientific_lab_runs (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  experiment_title TEXT NOT NULL,
  discipline TEXT NOT NULL,
  lab_mode TEXT NOT NULL DEFAULT 'simulated',
  hypothesis TEXT NOT NULL,
  independent_var TEXT NOT NULL,
  dependent_var TEXT NOT NULL,
  control_vars_json TEXT NOT NULL DEFAULT '[]',
  recorded_observations TEXT NOT NULL,
  conclusion_text TEXT NOT NULL,
  reasoning_score_pct INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS real_world_problems (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  domain TEXT NOT NULL,
  region_scope TEXT NOT NULL,
  problem_kind TEXT NOT NULL,
  difficulty TEXT NOT NULL,
  summary TEXT NOT NULL,
  constraints_json TEXT NOT NULL DEFAULT '[]',
  source_reference TEXT NOT NULL,
  verified_date TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS pbl_projects (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  title TEXT NOT NULL,
  problem_id TEXT DEFAULT '',
  current_stage TEXT NOT NULL DEFAULT 'research',
  research_notes TEXT DEFAULT '',
  design_plan TEXT DEFAULT '',
  prototype_notes TEXT DEFAULT '',
  test_findings TEXT DEFAULT '',
  skills_targeted_json TEXT NOT NULL DEFAULT '[]',
  portfolio_item_id TEXT DEFAULT '',
  updated_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS innovation_logs (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  invention_title TEXT NOT NULL,
  iteration_number INTEGER NOT NULL DEFAULT 1,
  hypothesis_or_goal TEXT NOT NULL,
  what_failed_or_changed TEXT NOT NULL,
  next_design_adjustment TEXT NOT NULL,
  ip_ownership_notice TEXT NOT NULL,
  is_private INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS digital_simulations (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  sim_type TEXT NOT NULL,
  parameters_json TEXT NOT NULL DEFAULT '{}',
  outputs_json TEXT NOT NULL DEFAULT '{}',
  student_interpretation TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS entrepreneurship_plans (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  venture_name TEXT NOT NULL,
  target_problem TEXT NOT NULL,
  value_proposition TEXT NOT NULL,
  unit_price_kes REAL NOT NULL,
  unit_cost_kes REAL NOT NULL,
  fixed_monthly_cost_kes REAL NOT NULL,
  projected_monthly_units INTEGER NOT NULL,
  break_even_units INTEGER NOT NULL,
  projected_monthly_net_kes REAL NOT NULL,
  risk_notes TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS financial_literacy_runs (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  scenario_name TEXT NOT NULL,
  monthly_income_kes REAL NOT NULL,
  needs_kes REAL NOT NULL,
  wants_kes REAL NOT NULL,
  savings_kes REAL NOT NULL,
  mobile_money_fee_pct REAL NOT NULL,
  annual_interest_pct REAL NOT NULL,
  months_horizon INTEGER NOT NULL,
  projected_balance_kes REAL NOT NULL,
  health_note TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS research_projects (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  research_question TEXT NOT NULL,
  methodology_type TEXT NOT NULL,
  methodology_summary TEXT NOT NULL,
  sources_json TEXT NOT NULL DEFAULT '[]',
  findings_summary TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS community_fieldwork (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  research_project_id TEXT DEFAULT '',
  title TEXT NOT NULL,
  location_context TEXT NOT NULL,
  observation_notes TEXT NOT NULL,
  safety_plan TEXT NOT NULL,
  guardian_approved INTEGER NOT NULL DEFAULT 0,
  educator_approved INTEGER NOT NULL DEFAULT 0,
  approved_by_uid TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS practical_assessments (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  skill_name TEXT NOT NULL,
  task_title TEXT NOT NULL,
  criterion_scores_json TEXT NOT NULL DEFAULT '[]',
  total_pct INTEGER NOT NULL DEFAULT 0,
  assessor_uid TEXT NOT NULL,
  assessor_name TEXT NOT NULL,
  assessor_notes TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS work_exposure_logs (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  organization_name TEXT NOT NULL,
  role_shadowed TEXT NOT NULL,
  exposure_type TEXT NOT NULL,
  hours_logged REAL NOT NULL DEFAULT 1,
  reflection_notes TEXT NOT NULL,
  supervisor_name TEXT DEFAULT '',
  verified_by_educator INTEGER NOT NULL DEFAULT 0,
  date_completed TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

-- PHASE 3: OPPORTUNITIES & FUTURE PREPARATION (F31-F40)
CREATE TABLE IF NOT EXISTS verified_opportunities (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  provider TEXT NOT NULL,
  country TEXT NOT NULL,
  curriculum_fit_json TEXT NOT NULL DEFAULT '[]',
  level_or_track TEXT NOT NULL,
  deadline_or_window TEXT NOT NULL,
  estimated_cost_or_award TEXT NOT NULL,
  entry_requirements TEXT NOT NULL,
  career_outcomes_json TEXT NOT NULL DEFAULT '[]',
  official_url TEXT NOT NULL,
  verification_date TEXT NOT NULL,
  source_verified INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS opportunity_applications (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  opportunity_id TEXT NOT NULL,
  opportunity_title TEXT NOT NULL,
  kind TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'saved',
  readiness_notes TEXT DEFAULT '',
  target_date TEXT DEFAULT '',
  updated_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS career_reality_profiles (
  id TEXT PRIMARY KEY,
  career_title TEXT NOT NULL,
  sector TEXT NOT NULL,
  daily_tasks_json TEXT NOT NULL DEFAULT '[]',
  required_competencies_json TEXT NOT NULL DEFAULT '[]',
  entry_qualifications TEXT NOT NULL,
  compensation_range_kes TEXT NOT NULL,
  salary_source_note TEXT NOT NULL,
  outlook_summary TEXT NOT NULL,
  verified_date TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS career_day_runs (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  career_profile_id TEXT NOT NULL,
  career_title TEXT NOT NULL,
  scenario_prompt TEXT NOT NULL,
  chosen_action TEXT NOT NULL,
  reasoning_notes TEXT NOT NULL,
  advisory_feedback TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS future_pathway_scenarios (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  scenario_name TEXT NOT NULL,
  primary_route TEXT NOT NULL,
  backup_route TEXT NOT NULL,
  estimated_total_cost_kes REAL NOT NULL DEFAULT 0,
  duration_years REAL NOT NULL DEFAULT 4,
  key_assumptions_json TEXT NOT NULL DEFAULT '[]',
  contingency_plan TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS apprenticeship_listings (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  organization TEXT NOT NULL,
  sector TEXT NOT NULL,
  location TEXT NOT NULL,
  stipend_kes TEXT NOT NULL,
  min_age_years INTEGER NOT NULL DEFAULT 16,
  safeguarding_verified INTEGER NOT NULL DEFAULT 1,
  institution_id TEXT DEFAULT '',
  deadline_date TEXT NOT NULL,
  description TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS apprenticeship_applications (
  id TEXT PRIMARY KEY,
  listing_id TEXT NOT NULL,
  listing_title TEXT NOT NULL,
  student_id TEXT NOT NULL,
  motivation_note TEXT NOT NULL,
  guardian_approved INTEGER NOT NULL DEFAULT 0,
  institution_approved INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending_guardian',
  created_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS verified_mentors (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  profession TEXT NOT NULL,
  sector TEXT NOT NULL,
  bio TEXT NOT NULL,
  institution_id TEXT DEFAULT '',
  safeguarding_cleared INTEGER NOT NULL DEFAULT 1,
  available_topics_json TEXT NOT NULL DEFAULT '[]'
);

CREATE TABLE IF NOT EXISTS mentor_connections (
  id TEXT PRIMARY KEY,
  mentor_id TEXT NOT NULL,
  mentor_name TEXT NOT NULL,
  student_id TEXT NOT NULL,
  goal_topic TEXT NOT NULL,
  guardian_approved INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending_guardian',
  created_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

-- PHASE 4: COLLABORATION, ACCESSIBILITY & INCLUSION (F41-F59)
CREATE TABLE IF NOT EXISTS collab_documents (
  id TEXT PRIMARY KEY,
  circle_id TEXT NOT NULL,
  title TEXT NOT NULL,
  content_markdown TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  last_edited_by_uid TEXT NOT NULL,
  last_edited_by_name TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS collab_doc_revisions (
  id TEXT PRIMARY KEY,
  doc_id TEXT NOT NULL,
  editor_uid TEXT NOT NULL,
  editor_name TEXT NOT NULL,
  summary TEXT NOT NULL,
  char_delta INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  FOREIGN KEY (doc_id) REFERENCES collab_documents(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS academic_discussions (
  id TEXT PRIMARY KEY,
  subject TEXT NOT NULL,
  title TEXT NOT NULL,
  question_body TEXT NOT NULL,
  author_uid TEXT NOT NULL,
  author_name TEXT NOT NULL,
  reported_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS discussion_replies (
  id TEXT PRIMARY KEY,
  discussion_id TEXT NOT NULL,
  author_uid TEXT NOT NULL,
  author_name TEXT NOT NULL,
  author_role TEXT NOT NULL,
  body TEXT NOT NULL,
  is_accepted_answer INTEGER NOT NULL DEFAULT 0,
  reported_flag INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  FOREIGN KEY (discussion_id) REFERENCES academic_discussions(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS peer_explanations (
  id TEXT PRIMARY KEY,
  subject TEXT NOT NULL,
  concept_title TEXT NOT NULL,
  explanation_text TEXT NOT NULL,
  author_uid TEXT NOT NULL,
  author_name TEXT NOT NULL,
  verified_by_educator INTEGER NOT NULL DEFAULT 0,
  verified_by_uid TEXT DEFAULT '',
  helpful_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS student_publications (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  student_name TEXT NOT NULL,
  title TEXT NOT NULL,
  abstract_text TEXT NOT NULL,
  body_markdown TEXT NOT NULL,
  citations_json TEXT NOT NULL DEFAULT '[]',
  review_status TEXT NOT NULL DEFAULT 'submitted',
  reviewer_notes TEXT DEFAULT '',
  reviewed_by_uid TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS debate_sessions (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  motion TEXT NOT NULL,
  stance TEXT NOT NULL,
  opening_statement TEXT NOT NULL,
  rebuttal_points TEXT NOT NULL,
  counterargument_response TEXT NOT NULL,
  rubric_feedback TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS cross_school_projects (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  theme TEXT NOT NULL,
  host_institution_id TEXT DEFAULT '',
  host_institution_name TEXT NOT NULL,
  participating_institutions_json TEXT NOT NULL DEFAULT '[]',
  guardian_consent_required INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS interest_communities (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  interest_category TEXT NOT NULL,
  description TEXT NOT NULL,
  moderation_level TEXT NOT NULL DEFAULT 'educator_moderated'
);

CREATE TABLE IF NOT EXISTS interest_community_members (
  community_id TEXT NOT NULL,
  user_uid TEXT NOT NULL,
  joined_at TEXT NOT NULL,
  PRIMARY KEY (community_id, user_uid)
);

CREATE TABLE IF NOT EXISTS educational_events (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  organizer_name TEXT NOT NULL,
  institution_id TEXT DEFAULT '',
  event_date TEXT NOT NULL,
  event_mode TEXT NOT NULL,
  description TEXT NOT NULL,
  requires_guardian_rsvp INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS event_rsvps (
  event_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending_guardian',
  updated_at TEXT NOT NULL,
  PRIMARY KEY (event_id, student_id)
);

CREATE TABLE IF NOT EXISTS student_representation_feedback (
  id TEXT PRIMARY KEY,
  institution_id TEXT DEFAULT '',
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  feedback_body TEXT NOT NULL,
  is_anonymous INTEGER NOT NULL DEFAULT 0,
  author_uid TEXT NOT NULL,
  author_display TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'submitted',
  admin_response TEXT DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS student_accessibility_prefs (
  student_id TEXT PRIMARY KEY,
  font_scale REAL NOT NULL DEFAULT 1.0,
  reduced_motion INTEGER NOT NULL DEFAULT 0,
  low_bandwidth_mode INTEGER NOT NULL DEFAULT 0,
  tts_rate REAL NOT NULL DEFAULT 1.0,
  preferred_tts_voice TEXT DEFAULT '',
  high_contrast INTEGER NOT NULL DEFAULT 0,
  dyslexia_font INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS content_translations (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  source_text TEXT NOT NULL,
  target_language TEXT NOT NULL,
  translated_text TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

-- PHASE 5: CLASSROOM & INSTITUTIONAL INTELLIGENCE (F19, F60-F70)
CREATE TABLE IF NOT EXISTS curriculum_outcomes (
  id TEXT PRIMARY KEY,
  curriculum TEXT NOT NULL,
  subject TEXT NOT NULL,
  grade_band TEXT NOT NULL,
  outcome_code TEXT NOT NULL,
  description TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS curriculum_coverage (
  outcome_id TEXT NOT NULL,
  institution_id TEXT NOT NULL,
  teacher_uid TEXT NOT NULL,
  covered INTEGER NOT NULL DEFAULT 0,
  evidence_note TEXT DEFAULT '',
  updated_at TEXT NOT NULL,
  PRIMARY KEY (outcome_id, institution_id)
);

CREATE TABLE IF NOT EXISTS lesson_versions (
  id TEXT PRIMARY KEY,
  institution_id TEXT DEFAULT '',
  title TEXT NOT NULL,
  subject TEXT NOT NULL,
  curriculum TEXT NOT NULL,
  version_number INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'draft',
  source_origin TEXT NOT NULL DEFAULT 'educator_authored',
  content_markdown TEXT NOT NULL,
  author_uid TEXT NOT NULL,
  author_name TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS assessment_rubrics (
  id TEXT PRIMARY KEY,
  institution_id TEXT DEFAULT '',
  title TEXT NOT NULL,
  subject TEXT NOT NULL,
  criteria_json TEXT NOT NULL DEFAULT '[]',
  created_by_uid TEXT NOT NULL,
  created_by_name TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS class_assignments (
  id TEXT PRIMARY KEY,
  institution_id TEXT DEFAULT '',
  title TEXT NOT NULL,
  subject TEXT NOT NULL,
  curriculum TEXT NOT NULL,
  due_date TEXT NOT NULL,
  rubric_id TEXT DEFAULT '',
  instructions TEXT NOT NULL,
  teacher_uid TEXT NOT NULL,
  teacher_name TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS assignment_submissions (
  id TEXT PRIMARY KEY,
  assignment_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  student_name TEXT NOT NULL,
  submission_text TEXT NOT NULL,
  extension_requested_until TEXT DEFAULT '',
  score_pct INTEGER,
  rubric_breakdown_json TEXT DEFAULT '{}',
  educator_feedback TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'submitted',
  submitted_at TEXT NOT NULL,
  FOREIGN KEY (assignment_id) REFERENCES class_assignments(id) ON DELETE CASCADE,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS live_poll_sessions (
  id TEXT PRIMARY KEY,
  institution_id TEXT DEFAULT '',
  question_prompt TEXT NOT NULL,
  options_json TEXT NOT NULL DEFAULT '[]',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_by_uid TEXT NOT NULL,
  created_by_name TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS live_poll_responses (
  poll_id TEXT NOT NULL,
  responder_uid TEXT NOT NULL,
  selected_index INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (poll_id, responder_uid),
  FOREIGN KEY (poll_id) REFERENCES live_poll_sessions(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS teaching_experiments (
  id TEXT PRIMARY KEY,
  institution_id TEXT DEFAULT '',
  title TEXT NOT NULL,
  hypothesis TEXT NOT NULL,
  strategy_used TEXT NOT NULL,
  cohort_observation TEXT NOT NULL,
  confounding_factors TEXT NOT NULL,
  conclusion TEXT DEFAULT '',
  educator_uid TEXT NOT NULL,
  educator_name TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS learning_difficulty_alerts (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  student_name TEXT NOT NULL,
  subject TEXT NOT NULL,
  pattern_summary TEXT NOT NULL,
  evidence_count INTEGER NOT NULL DEFAULT 1,
  intervention_status TEXT NOT NULL DEFAULT 'open',
  educator_action_note TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS school_resources_inventory (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL,
  item_name TEXT NOT NULL,
  category TEXT NOT NULL,
  quantity_total INTEGER NOT NULL DEFAULT 1,
  quantity_available INTEGER NOT NULL DEFAULT 1,
  location_note TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS school_resource_bookings (
  id TEXT PRIMARY KEY,
  resource_id TEXT NOT NULL,
  resource_name TEXT NOT NULL,
  institution_id TEXT NOT NULL,
  booked_by_uid TEXT NOT NULL,
  booked_by_name TEXT NOT NULL,
  booking_date TEXT NOT NULL,
  purpose TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'reserved',
  FOREIGN KEY (resource_id) REFERENCES school_resources_inventory(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS institutional_programmes (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL,
  programme_name TEXT NOT NULL,
  objective TEXT NOT NULL,
  participants_count INTEGER NOT NULL DEFAULT 0,
  outcome_summary TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS teacher_cpd_records (
  id TEXT PRIMARY KEY,
  teacher_uid TEXT NOT NULL,
  teacher_name TEXT NOT NULL,
  institution_id TEXT DEFAULT '',
  workshop_title TEXT NOT NULL,
  hours_completed REAL NOT NULL DEFAULT 1,
  reflection_notes TEXT NOT NULL,
  verified_by_admin INTEGER NOT NULL DEFAULT 0,
  completed_date TEXT NOT NULL
);

-- PHASE 6: MEASUREMENT & PERSONAL DEVELOPMENT (F15, F16, F18, F20, F71-F90)
CREATE TABLE IF NOT EXISTS cognitive_puzzle_runs (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  puzzle_type TEXT NOT NULL,
  difficulty TEXT NOT NULL,
  prompt TEXT NOT NULL,
  is_correct INTEGER NOT NULL DEFAULT 0,
  strategy_note TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS transfer_assessments (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  source_concept TEXT NOT NULL,
  new_context_scenario TEXT NOT NULL,
  student_response TEXT NOT NULL,
  transfer_score_pct INTEGER NOT NULL DEFAULT 0,
  feedback TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS learning_experiments (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  title TEXT NOT NULL,
  method_a TEXT NOT NULL,
  method_b TEXT NOT NULL,
  metric_tracked TEXT NOT NULL,
  result_summary TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS recommendation_feedback (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  recommendation_id TEXT NOT NULL,
  recommendation_title TEXT NOT NULL,
  evidence_summary TEXT NOT NULL,
  rating TEXT NOT NULL,
  comment TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS personal_challenges (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  title TEXT NOT NULL,
  target_days INTEGER NOT NULL DEFAULT 7,
  completed_days INTEGER NOT NULL DEFAULT 0,
  reflection_prompt TEXT NOT NULL,
  latest_reflection TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS decision_journal_entries (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  decision_title TEXT NOT NULL,
  options_considered TEXT NOT NULL,
  expected_outcome TEXT NOT NULL,
  hindsight_reflection TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS values_reflections (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  core_values_json TEXT NOT NULL DEFAULT '[]',
  motivation_reflection TEXT NOT NULL,
  community_impact_goal TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS citizenship_media_runs (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  lab_kind TEXT NOT NULL,
  scenario_key TEXT NOT NULL,
  scenario_title TEXT NOT NULL,
  learner_analysis TEXT NOT NULL,
  score_pct INTEGER NOT NULL DEFAULT 0,
  key_takeaway TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS independent_projects (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  title TEXT NOT NULL,
  passion_topic TEXT NOT NULL,
  milestones_json TEXT NOT NULL DEFAULT '[]',
  reflection_notes TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

-- PHASE 7: PLATFORM ECOSYSTEM & DEVELOPER CONSOLE (F91-F100)
CREATE TABLE IF NOT EXISTS marketplace_listings (
  id TEXT PRIMARY KEY,
  resource_id TEXT DEFAULT '',
  title TEXT NOT NULL,
  author_name TEXT NOT NULL,
  institution_name TEXT DEFAULT '',
  license_type TEXT NOT NULL DEFAULT 'open_educational_resource',
  price_kes INTEGER NOT NULL DEFAULT 0,
  version_tag TEXT NOT NULL DEFAULT '1.0.0',
  moderation_status TEXT NOT NULL DEFAULT 'pending',
  moderator_note TEXT DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS institutional_integrations (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL,
  institution_name TEXT NOT NULL,
  provider_type TEXT NOT NULL,
  endpoint_url TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'unconfigured_needs_credentials',
  last_validated_at TEXT DEFAULT '',
  setup_instructions TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS developer_api_keys (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  key_prefix TEXT NOT NULL,
  key_hash TEXT NOT NULL,
  scopes_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'active',
  last_used_at TEXT DEFAULT '',
  created_by_uid TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS feature_flags (
  flag_key TEXT PRIMARY KEY,
  description TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  rollout_percentage INTEGER NOT NULL DEFAULT 100,
  target_institutions_json TEXT NOT NULL DEFAULT '[]',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ab_experiments (
  id TEXT PRIMARY KEY,
  experiment_key TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  linked_flag_key TEXT NOT NULL,
  variant_a TEXT NOT NULL,
  variant_b TEXT NOT NULL,
  ethical_guardrail_note TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'running',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ab_assignments (
  experiment_key TEXT NOT NULL,
  user_uid TEXT NOT NULL,
  assigned_variant TEXT NOT NULL,
  assigned_at TEXT NOT NULL,
  PRIMARY KEY (experiment_key, user_uid)
);

CREATE TABLE IF NOT EXISTS system_incidents (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  severity TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'investigating',
  public_summary TEXT NOT NULL,
  internal_notes TEXT DEFAULT '',
  opened_at TEXT NOT NULL,
  resolved_at TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS research_hypotheses (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  hypothesis_statement TEXT NOT NULL,
  stage TEXT NOT NULL DEFAULT 'proposed',
  linked_roadmap_votes INTEGER NOT NULL DEFAULT 0,
  findings_summary TEXT DEFAULT '',
  updated_at TEXT NOT NULL
);
`);

  seedExpansionReferenceData(db);
}

function seedExpansionReferenceData(db: DatabaseSync): void {
  const now = nowIso();

  const probCount = (db.prepare("SELECT COUNT(*) AS cnt FROM real_world_problems").get() as { cnt: number }).cnt;
  if (probCount === 0) {
    const insProb = db.prepare(
      `INSERT INTO real_world_problems (id, title, domain, region_scope, problem_kind, difficulty, summary, constraints_json, source_reference, verified_date)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const problems = [
      {
        id: "rwp-periurban-water",
        title: "Peri-Urban Clean Water Distribution Losses",
        domain: "Civil & Environmental Engineering",
        regionScope: "Kenya (County Water Utilities)",
        problemKind: "real_civic",
        difficulty: "intermediate",
        summary: "Community kiosks lose up to 35% of pumped water due to unmonitored pipe leaks and irregular pump scheduling.",
        constraints: ["Low-cost sensor budget under KES 15,000", "Works during grid power outages", "Maintainable by local technicians"],
        sourceReference: "WASREB Impact Report Reference Framework",
        verifiedDate: "2026-09-15",
      },
      {
        id: "rwp-postharvest-grain",
        title: "Smallholder Maize Post-Harvest Moisture Spoilage",
        domain: "Agri-Tech & Food Security",
        regionScope: "East Africa",
        problemKind: "real_civic",
        difficulty: "foundational",
        summary: "Smallholder farmers lose stored grain to aflatoxin and dampness when moisture exceeds 13.5% before bagging.",
        constraints: ["Off-grid drying or measurement", "Per-cooperative cost < KES 25,000", "Simple visual indicator"],
        sourceReference: "Kenya Agricultural & Livestock Research Context",
        verifiedDate: "2026-09-20",
      },
      {
        id: "rwp-fictional-orbit-relay",
        title: "Fictional Case: Lunar Relay Solar Scheduling",
        domain: "Physics & Systems Modeling",
        regionScope: "Global Classroom Simulation",
        problemKind: "fictional_case",
        difficulty: "advanced",
        summary: "Design a battery sizing and packet-priority schedule for a fictional rover experiencing 14-day eclipse windows.",
        constraints: ["Fictional teaching simulation", "Energy conservation equations", "Thermal minimum 220K"],
        sourceReference: "Curriculum Simulation Exercise",
        verifiedDate: "2026-10-01",
      },
    ];
    for (const p of problems) {
      insProb.run(p.id, p.title, p.domain, p.regionScope, p.problemKind, p.difficulty, p.summary, JSON.stringify(p.constraints), p.sourceReference, p.verifiedDate);
    }
  }

  const oppCount = (db.prepare("SELECT COUNT(*) AS cnt FROM verified_opportunities").get() as { cnt: number }).cnt;
  if (oppCount === 0) {
    const insOpp = db.prepare(
      `INSERT INTO verified_opportunities (
        id, kind, title, provider, country, curriculum_fit_json, level_or_track, deadline_or_window,
        estimated_cost_or_award, entry_requirements, career_outcomes_json, official_url, verification_date, source_verified
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
    );
    const items = [
      {
        id: "opp-sch-equity-wings",
        kind: "scholarship",
        title: "Wings to Fly & Equity Leaders Program",
        provider: "Equity Group Foundation",
        country: "Kenya",
        curriculumFit: ["CBC", "8-4-4"],
        levelOrTrack: "Secondary to University Transition",
        deadlineOrWindow: "Annual Post-KCSE / Term 1 Window",
        estimatedCostOrAward: "Full Tuition + Mentorship & Stipend",
        entryRequirements: "Top national/county academic standing plus demonstrated community leadership and financial need verification.",
        careerOutcomes: ["Engineering", "Medicine", "Finance", "Public Policy"],
        officialUrl: "https://equitygroupfoundation.com/wings-to-fly/",
        verificationDate: "2026-10-01",
      },
      {
        id: "opp-sch-mastercard-af",
        kind: "scholarship",
        title: "Mastercard Foundation Scholars Program",
        provider: "Partner African & Global Universities",
        country: "Kenya / Pan-African",
        curriculumFit: ["CBC", "8-4-4", "IGCSE", "IB"],
        levelOrTrack: "Undergraduate STEM, Health & Leadership",
        deadlineOrWindow: "Oct – Jan Annual Cycle",
        estimatedCostOrAward: "Full Tuition, Housing, Stipend & Leadership",
        entryRequirements: "Strong academic transcript, community impact portfolio, and essay demonstrating ethical leadership.",
        careerOutcomes: ["Renewable Energy", "Software Engineering", "Biomedical Science"],
        officialUrl: "https://mastercardfdn.org/all/scholars/",
        verificationDate: "2026-10-01",
      },
      {
        id: "opp-inst-uon-eng",
        kind: "institution",
        title: "University of Nairobi · BSc Electrical & Electronic Engineering",
        provider: "University of Nairobi",
        country: "Kenya",
        curriculumFit: ["8-4-4", "CBC", "IGCSE", "IB"],
        levelOrTrack: "Undergraduate Degree (5 Years)",
        deadlineOrWindow: "KUCCPS / May & September Intakes",
        estimatedCostOrAward: "Approx. KES 160,000–280,000 / year (KUCCPS/HEF Bands apply)",
        entryRequirements: "Strong cluster passes in Mathematics, Physics, Chemistry, and English/Kiswahili.",
        careerOutcomes: ["Power Systems Engineer", "Embedded Hardware Designer", "Telecoms Architect"],
        officialUrl: "https://www.uonbi.ac.ke/",
        verificationDate: "2026-09-28",
      },
      {
        id: "opp-inst-tvet-ktti",
        kind: "institution",
        title: "Kenya Coast / Kabete National Polytechnic · Diploma in Mechatronics",
        provider: "TVET Kenya Accredited Polytechnic",
        country: "Kenya",
        curriculumFit: ["CBC", "8-4-4"],
        levelOrTrack: "Technical Diploma (3 Years)",
        deadlineOrWindow: "January / May / September Intakes",
        estimatedCostOrAward: "Approx. KES 56,420 / year (TVET Government Capitation eligible)",
        entryRequirements: "KCSE Mean Grade C- or Artisan/Craft progression with Mathematics & Physical Sciences.",
        careerOutcomes: ["Industrial Automation Technician", "Solar Microgrid Installer", "Robotics Fabricator"],
        officialUrl: "https://www.tveta.go.ke/",
        verificationDate: "2026-09-28",
      },
      {
        id: "opp-inst-strathmore-cs",
        kind: "institution",
        title: "Strathmore University · BSc Informatics & Computer Science",
        provider: "Strathmore University",
        country: "Kenya",
        curriculumFit: ["8-4-4", "CBC", "IGCSE", "IB"],
        levelOrTrack: "Undergraduate Degree (4 Years)",
        deadlineOrWindow: "Rolling Entrance Exams",
        estimatedCostOrAward: "Approx. KES 480,000 / year (Merit scholarships available)",
        entryRequirements: "KCSE B+ or IGCSE/IB equivalent + Strathmore Mathematics & English entrance test.",
        careerOutcomes: ["Software Engineer", "Data Scientist", "Cybersecurity Analyst"],
        officialUrl: "https://strathmore.edu/",
        verificationDate: "2026-09-28",
      },
      {
        id: "opp-comp-ksef",
        kind: "competition",
        title: "Kenya Science and Engineering Fair (KSEF)",
        provider: "Ministry of Education & KSEF Committee",
        country: "Kenya",
        curriculumFit: ["CBC", "8-4-4"],
        levelOrTrack: "Sub-County → County → National",
        deadlineOrWindow: "Term 1 & Term 2 School Calendar",
        estimatedCostOrAward: "National Recognition + Global ISEF Nomination Track",
        entryRequirements: "Original student research/prototype paper + live demonstration judged on scientific method.",
        careerOutcomes: ["Research Scientist", "Applied Engineer", "Patent Inventor"],
        officialUrl: "https://www.education.go.ke/",
        verificationDate: "2026-09-22",
      },
      {
        id: "opp-comp-pan-african-math",
        kind: "competition",
        title: "Kenya Mathematical Olympiad & Pan-African Maths Olympiad Track",
        provider: "University of Nairobi School of Mathematics",
        country: "Kenya / Pan-African",
        curriculumFit: ["CBC", "8-4-4", "IGCSE", "IB"],
        levelOrTrack: "Secondary Learners",
        deadlineOrWindow: "March – May Selection Rounds",
        estimatedCostOrAward: "National Olympiad Squad & University Mentorship",
        entryRequirements: "High problem-solving proof ability evaluated in Round 1 & Round 2 olympiad papers.",
        careerOutcomes: ["Pure Mathematician", "Quantitative Researcher", "Algorithms Engineer"],
        officialUrl: "https://mathematics.uonbi.ac.ke/",
        verificationDate: "2026-09-22",
      },
    ];
    for (const o of items) {
      insOpp.run(
        o.id, o.kind, o.title, o.provider, o.country, JSON.stringify(o.curriculumFit),
        o.levelOrTrack, o.deadlineOrWindow, o.estimatedCostOrAward, o.entryRequirements,
        JSON.stringify(o.careerOutcomes), o.officialUrl, o.verificationDate
      );
    }
  }

  const crCount = (db.prepare("SELECT COUNT(*) AS cnt FROM career_reality_profiles").get() as { cnt: number }).cnt;
  if (crCount === 0) {
    const insCareer = db.prepare(
      `INSERT INTO career_reality_profiles (id, career_title, sector, daily_tasks_json, required_competencies_json, entry_qualifications, compensation_range_kes, salary_source_note, outlook_summary, verified_date)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const profiles = [
      {
        id: "cr-renewable-eng",
        careerTitle: "Renewable Energy & Microgrid Engineer",
        sector: "Clean Energy & Infrastructure",
        dailyTasks: ["Model solar load profiles and battery inverter sizing", "Inspect rural mini-grid safety switches and telemetry", "Write cost-per-kWh feasibility proposals for county partners"],
        requiredCompetencies: ["Physics & Electrical Circuits", "Applied Mathematics", "Systems Problem-Solving", "Community Field Communication"],
        entryQualifications: "BSc Electrical/Energy Engineering or TVET Mechatronics Diploma + EPRA Solar T2/T3 licensing.",
        compensationRangeKes: "Entry: KES 65,000–110,000/mo · Mid-career: KES 180,000–350,000/mo",
        salarySourceNote: "Indicative Kenya engineering market survey bands (vary by employer & county).",
        outlookSummary: "High sustained East African demand across off-grid clinics, agricultural cold storage, and industrial solar.",
        verifiedDate: "2026-10-01",
      },
      {
        id: "cr-software-systems",
        careerTitle: "Software & Applied Data Systems Developer",
        sector: "Technology & Digital Infrastructure",
        dailyTasks: ["Design modular APIs and database schemas", "Write automated unit and security integration tests", "Collaborate on accessible low-bandwidth user interfaces"],
        requiredCompetencies: ["Structured Algorithmic Thinking", "Mathematics", "Technical Writing", "Collaborative Peer Review"],
        entryQualifications: "BSc Computer Science / Software Engineering or verified project portfolio + practical assessments.",
        compensationRangeKes: "Entry: KES 75,000–140,000/mo · Mid-career: KES 220,000–450,000/mo",
        salarySourceNote: "Indicative East Africa technology compensation benchmarks (no guaranteed placement).",
        outlookSummary: "Strong demand in fintech, agri-tech, health logistics, and educational technology.",
        verifiedDate: "2026-10-01",
      },
      {
        id: "cr-biotech-research",
        careerTitle: "Biochemistry & Public Health Lab Specialist",
        sector: "Healthcare & Life Sciences",
        dailyTasks: ["Run quantitative titration and spectrophotometer assays", "Document quality-control logs and biosafety protocols", "Analyze water or clinical sample data statistically"],
        requiredCompetencies: ["Chemistry", "Biology", "Scientific Experimental Control", "Data Literacy"],
        entryQualifications: "BSc Biochemistry / Medical Lab Sciences + professional regulatory board registration.",
        compensationRangeKes: "Entry: KES 55,000–95,000/mo · Senior Lab Lead: KES 150,000–280,000/mo",
        salarySourceNote: "Indicative Kenya healthcare & research institute pay grades.",
        outlookSummary: "Steady demand across county diagnostics, agricultural testing, and pharmaceutical QA.",
        verifiedDate: "2026-10-01",
      },
    ];
    for (const c of profiles) {
      insCareer.run(c.id, c.careerTitle, c.sector, JSON.stringify(c.dailyTasks), JSON.stringify(c.requiredCompetencies), c.entryQualifications, c.compensationRangeKes, c.salarySourceNote, c.outlookSummary, c.verifiedDate);
    }
  }

  const mentorCount = (db.prepare("SELECT COUNT(*) AS cnt FROM verified_mentors").get() as { cnt: number }).cnt;
  if (mentorCount === 0) {
    const insM = db.prepare(
      `INSERT INTO verified_mentors (id, full_name, profession, sector, bio, institution_id, safeguarding_cleared, available_topics_json)
       VALUES (?, ?, ?, ?, ?, '', 1, ?)`
    );
    insM.run("mentor-eng-wanjiku", "Eng. Grace Wanjiku", "Grid Solar Systems Lead", "Clean Energy", "10 years deploying county school & clinic microgrids across Rift Valley.", JSON.stringify(["Solar Sizing", "TVET vs Degree Routes", "KSEF Prototypes"]));
    insM.run("mentor-dr-otieno", "Dr. Samuel Otieno", "Applied Mathematician & Data Educator", "STEM Research", "Guides secondary students transitioning into olympiads, computer science, and statistical modeling.", JSON.stringify(["Math Olympiad Prep", "Algorithmic Thinking", "Scholarship Essays"]));
  }

  const appCount = (db.prepare("SELECT COUNT(*) AS cnt FROM apprenticeship_listings").get() as { cnt: number }).cnt;
  if (appCount === 0) {
    const insApp = db.prepare(
      `INSERT INTO apprenticeship_listings (id, title, organization, sector, location, stipend_kes, min_age_years, safeguarding_verified, institution_id, deadline_date, description, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, '', ?, ?, ?)`
    );
    insApp.run("appr-solar-shadow", "Junior Solar Microgrid Field Shadowing (School Holiday)", "Kifaru Clean Energy Co-op", "Renewable Energy", "Nakuru / Hybrid", "KES 8,000 transport stipend", 16, "2026-12-20", "Two-week supervised observational shadowing requiring verified guardian consent and host school sign-off.", now);
    insApp.run("appr-civic-data", "Civic Water & Sanitation Data Lab Apprentice", "Nairobi Youth Civic Lab", "Civic Tech", "Nairobi / Remote", "KES 10,000 stipend", 16, "2026-12-28", "Assist mentors in cleaning public borehole telemetry datasets with full minor-safeguarding supervision.", now);
  }

  const outCount = (db.prepare("SELECT COUNT(*) AS cnt FROM curriculum_outcomes").get() as { cnt: number }).cnt;
  if (outCount === 0) {
    const insOut = db.prepare(
      `INSERT INTO curriculum_outcomes (id, curriculum, subject, grade_band, outcome_code, description)
       VALUES (?, ?, ?, ?, ?, ?)`
    );
    insOut.run("out-cbc-math-1", "CBC", "Mathematics", "Grade 10", "CBC-M10-01", "Solve linear equations, inequalities, and interpret real-world budget constraints algebraically.");
    insOut.run("out-cbc-math-2", "CBC", "Mathematics", "Grade 10", "CBC-M10-02", "Formulate and analyze quadratic models using completing-the-square and vertex symmetry.");
    insOut.run("out-cbc-chem-1", "CBC", "Chemistry", "Grade 10", "CBC-C10-01", "Calculate molar concentrations and stoichiometric mass conservation in aqueous reactions.");
    insOut.run("out-igcse-phys-1", "IGCSE", "Physics", "Grade 10", "IGCSE-P10-01", "Apply conservation of mechanical energy and kinematic equations to projectile and transport motion.");
  }

  const commCount = (db.prepare("SELECT COUNT(*) AS cnt FROM interest_communities").get() as { cnt: number }).cnt;
  if (commCount === 0) {
    const insComm = db.prepare(
      `INSERT INTO interest_communities (id, name, interest_category, description, moderation_level) VALUES (?, ?, ?, ?, ?)`
    );
    insComm.run("comm-robotics-makers", "Hardware & Solar Makers Club", "Engineering & Robotics", "Educator-moderated community sharing safe circuit prototypes and KSEF build logs.", "educator_moderated");
    insComm.run("comm-civic-writers", "Civic Journalism & Debate Guild", "Writing & Humanities", "Peer critique space for cited essays, debate preparation, and school newsletter articles.", "educator_moderated");
    insComm.run("comm-olympiad-circle", "Proofs & Puzzles Circle", "Mathematics & Logic", "Collaborative non-ranked problem sharing for olympiad and spatial reasoning practice.", "admin_verified");
  }

  const flagCount = (db.prepare("SELECT COUNT(*) AS cnt FROM feature_flags").get() as { cnt: number }).cnt;
  if (flagCount === 0) {
    const insFlag = db.prepare(
      `INSERT INTO feature_flags (flag_key, description, enabled, rollout_percentage, target_institutions_json, updated_at) VALUES (?, ?, ?, ?, '[]', ?)`
    );
    insFlag.run("practice_studio_pbl", "Enable Phase 2 Interactive STEM, Writing & PBL Studios", 1, 100, now);
    insFlag.run("opportunities_directory", "Enable Verified Scholarships, Universities & Mentors Directory", 1, 100, now);
    insFlag.run("community_collab_docs", "Enable Phase 4 Collaborative Docs, Debates & Accessibility Suite", 1, 100, now);
    insFlag.run("live_classroom_polls", "Enable Phase 5 Live Classroom Questioning & Polling", 1, 100, now);
    insFlag.run("growth_evidence_graph", "Enable Phase 6 Longitudinal Evidence Graph & Custom Report Builder", 1, 100, now);
  }
}
