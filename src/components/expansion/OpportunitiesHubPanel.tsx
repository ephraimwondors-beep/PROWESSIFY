import React, { useEffect, useState } from 'react';
import {
  Award,
  Briefcase,
  Compass,
  ExternalLink,
  GitCompare,
  GraduationCap,
  ShieldCheck,
  Trophy,
  Users,
} from 'lucide-react';
import {
  applyForApprenticeship,
  approveApprenticeship,
  fetchOpportunitiesBundle,
  guardianApproveMentorConnection,
  requestMentorConnection,
  saveFuturePathwayScenario,
  submitCareerDayRun,
  trackOpportunity,
  type OpportunitiesResponse,
} from '../../lib/expansionApiClient';
import { hapticError, hapticSelection, hapticSuccess } from '../../lib/haptics';
import type { StudentProfile, UserAccount } from '../../types/prowessify';

type OppSubTab = 'directory' | 'careers_gap' | 'scenarios_sim' | 'apprenticeships_mentors';

interface OpportunitiesHubPanelProps {
  student: StudentProfile;
  currentUser: UserAccount;
}

export const OpportunitiesHubPanel: React.FC<OpportunitiesHubPanelProps> = ({
  student,
  currentUser,
}) => {
  const [subTab, setSubTab] = useState<OppSubTab>('directory');
  const [bundle, setBundle] = useState<OpportunitiesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [kindFilter, setKindFilter] = useState<'all' | 'scholarship' | 'institution' | 'competition'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [compareIds, setCompareIds] = useState<string[]>([]);

  // Career day simulation (F36)
  const [selectedCareerId, setSelectedCareerId] = useState('cr-renewable-eng');
  const [careerAction, setCareerAction] = useState('');
  const [careerReasoning, setCareerReasoning] = useState('');

  // Future Pathway Scenario Planner & Decision Simulator (F40 & F85)
  const [scenName, setScenName] = useState('');
  const [primaryRoute, setPrimaryRoute] = useState('');
  const [backupRoute, setBackupRoute] = useState('');
  const [scenCost, setScenCost] = useState('450000');
  const [scenYears, setScenYears] = useState('4');
  const [scenContingency, setScenContingency] = useState('');

  // Apprenticeship & Mentor requests (F37, F39)
  const [apprMotivation, setApprMotivation] = useState('');
  const [mentorTopic, setMentorTopic] = useState('');

  const isGuardian =
    currentUser.role === 'platform_owner' ||
    (currentUser.role === 'parent' &&
      (student.linkedParentUids.includes(currentUser.uid) || student.ownerUid === currentUser.uid));
  const isVerifiedStaff =
    currentUser.role === 'platform_owner' ||
    (currentUser.verificationStatus === 'verified' &&
      (currentUser.role === 'teacher' || currentUser.role === 'school_admin'));

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await fetchOpportunitiesBundle(student.id);
      setBundle(res);
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Unable to load opportunities.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [student.id]);

  const runAction = async (fn: () => Promise<OpportunitiesResponse>, msg: string) => {
    setBusy(true);
    setNotice(null);
    try {
      const next = await fn();
      setBundle(next);
      hapticSuccess();
      setNotice({ type: 'success', text: msg });
    } catch (err) {
      hapticError();
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Operation failed.' });
    } finally {
      setBusy(false);
    }
  };

  if (loading && !bundle) {
    return <div className="apple-card p-8 text-sm text-[#6E6E73]">Loading verified scholarships, institutions &amp; mentors...</div>;
  }

  const opportunities = (bundle?.opportunities || []).filter((o) => {
    const matchesKind = kindFilter === 'all' || o.kind === kindFilter;
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      o.title.toLowerCase().includes(q) ||
      o.provider.toLowerCase().includes(q) ||
      o.country.toLowerCase().includes(q) ||
      o.careerOutcomes.some((c) => c.toLowerCase().includes(q));
    return matchesKind && matchesSearch;
  });

  const comparedPrograms = (bundle?.opportunities || []).filter((o) => compareIds.includes(o.id));
  const activeScenario = bundle?.careerDayScenarios?.[selectedCareerId];

  return (
    <div className="space-y-6">
      <div className="apple-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#1D1D1F]">Opportunities, Pathways &amp; Future Preparation</h2>
            <p className="text-xs text-[#6E6E73]">
              Verified Kenyan &amp; global scholarships, degree/TVET comparison, realistic career expectations, skills gap mapping, and guardian-protected mentoring.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['directory', 'Scholarships · Universities · Olympiads'],
                ['careers_gap', 'Career Reality & Skills Gap'],
                ['scenarios_sim', 'Pathway Scenarios & Decision Simulator'],
                ['apprenticeships_mentors', 'Apprenticeships & Verified Mentors'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  hapticSelection();
                  setSubTab(id);
                }}
                className={`px-3 py-2 text-xs font-semibold rounded-xl cursor-pointer ${
                  subTab === id ? 'bg-[#37003C] text-white' : 'bg-[#F5F5F7] text-[#1D1D1F] hover:bg-black/[0.06]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {notice && (
          <div
            className={`p-3 rounded-xl text-xs font-medium flex items-center justify-between ${
              notice.type === 'error' ? 'bg-[#E90052]/10 text-[#A6003A]' : 'bg-[#047857]/10 text-[#047857]'
            }`}
          >
            <span>{notice.text}</span>
            <button type="button" onClick={() => setNotice(null)} className="underline cursor-pointer">
              Dismiss
            </button>
          </div>
        )}
      </div>

      {/* F31, F32, F33, F38: DIRECTORY + SIDE-BY-SIDE COMPARE */}
      {subTab === 'directory' && (
        <div className="space-y-6">
          <div className="apple-card p-4 flex flex-wrap gap-3 items-center justify-between">
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search scholarships, KUCCPS/TVET diplomas, olympiads..."
              className="flex-1 min-w-[220px] px-3.5 py-2 text-xs bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
            />
            <select
              value={kindFilter}
              onChange={(e) => setKindFilter(e.target.value as typeof kindFilter)}
              className="px-3 py-2 text-xs bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
            >
              <option value="all">All Verified Categories</option>
              <option value="scholarship">Scholarships &amp; Bursaries (F31)</option>
              <option value="institution">Universities &amp; TVET Polytechnics (F32)</option>
              <option value="competition">Olympiads &amp; Science Fairs (F38)</option>
            </select>
          </div>

          {comparedPrograms.length >= 2 && (
            <div className="apple-card p-5 space-y-3 border-2 border-[#37003C]/25">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#37003C] flex items-center gap-2">
                  <GitCompare className="w-4 h-4" />
                  F33 · Side-by-Side Course &amp; Opportunity Comparison ({comparedPrograms.length})
                </h3>
                <button
                  type="button"
                  onClick={() => setCompareIds([])}
                  className="text-xs text-[#6E6E73] hover:text-[#1D1D1F] cursor-pointer"
                >
                  Clear Comparison
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-black/[0.08] text-[#6E6E73]">
                      <th className="py-2 pr-3">Programme / Award</th>
                      <th className="py-2 pr-3">Track / Duration</th>
                      <th className="py-2 pr-3">Cost / Award</th>
                      <th className="py-2 pr-3">Entry Requirements</th>
                      <th className="py-2">Outcomes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.06]">
                    {comparedPrograms.map((cp) => (
                      <tr key={cp.id}>
                        <td className="py-2.5 pr-3 font-semibold">{cp.title}</td>
                        <td className="py-2.5 pr-3">{cp.levelOrTrack}</td>
                        <td className="py-2.5 pr-3 font-mono">{cp.estimatedCostOrAward}</td>
                        <td className="py-2.5 pr-3 text-[#6E6E73]">{cp.entryRequirements}</td>
                        <td className="py-2.5">{cp.careerOutcomes.join(', ')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="grid md:grid-cols-2 gap-4">
            {opportunities.map((opp) => {
              const tracked = bundle?.applications.find((a) => a.opportunityId === opp.id);
              const inCompare = compareIds.includes(opp.id);
              const fitsStudent = opp.curriculumFit.includes(student.curriculum);
              return (
                <div key={opp.id} className="apple-card p-5 space-y-3 flex flex-col justify-between">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-semibold">
                      <span className="text-[#37003C] uppercase inline-flex items-center gap-1">
                        {opp.kind === 'scholarship' ? <Award className="w-3.5 h-3.5" /> : opp.kind === 'institution' ? <GraduationCap className="w-3.5 h-3.5" /> : <Trophy className="w-3.5 h-3.5" />}
                        {opp.kind} · {opp.country}
                      </span>
                      <span className={fitsStudent ? 'text-[#047857]' : 'text-[#6E6E73]'}>
                        {fitsStudent ? `Matches ${student.curriculum}` : opp.curriculumFit.join('/')}
                      </span>
                    </div>
                    <h4 className="text-sm font-bold text-[#1D1D1F]">{opp.title}</h4>
                    <p className="text-xs text-[#6E6E73]">{opp.provider} · {opp.levelOrTrack}</p>
                    <p className="text-xs font-mono text-[#1D1D1F]">{opp.estimatedCostOrAward}</p>
                    <p className="text-xs text-[#6E6E73]">{opp.entryRequirements}</p>
                    <p className="text-[11px] text-[#6E6E73]">
                      Window: {opp.deadlineOrWindow} · Source verified {opp.verificationDate}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-black/[0.06]">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          void runAction(
                            () =>
                              trackOpportunity(student.id, {
                                opportunityId: opp.id,
                                status: tracked ? 'in_progress' : 'saved',
                                readinessNotes: `Curriculum alignment: ${student.curriculum}`,
                              }),
                            tracked ? 'Application moved to In Progress.' : 'Saved to Opportunity Tracker.'
                          )
                        }
                        className={`px-3 py-1.5 text-[11px] font-semibold rounded-lg cursor-pointer ${
                          tracked ? 'bg-[#047857] text-white' : 'bg-[#37003C] text-white'
                        }`}
                      >
                        {tracked ? `Tracked (${tracked.status})` : 'Save & Track'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setCompareIds((prev) =>
                            prev.includes(opp.id) ? prev.filter((id) => id !== opp.id) : [...prev.slice(-2), opp.id]
                          )
                        }
                        className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border cursor-pointer ${
                          inCompare ? 'bg-[#37003C]/10 border-[#37003C] text-[#37003C]' : 'border-black/[0.1] text-[#6E6E73]'
                        }`}
                      >
                        {inCompare ? 'Comparing' : 'Compare'}
                      </button>
                    </div>
                    <a
                      href={opp.officialUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#37003C] hover:underline"
                    >
                      Official Site
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* F34, F35, F36: CAREER REALITY, AUTOMATED SKILLS GAP & CAREER DAY SCENARIOS */}
      {subTab === 'careers_gap' && (
        <div className="space-y-6">
          <div className="grid lg:grid-cols-3 gap-4">
            {(bundle?.careerProfiles || []).map((cp) => {
              const gap = bundle?.skillsGaps?.[cp.id];
              return (
                <div key={cp.id} className="apple-card p-5 space-y-3">
                  <div>
                    <span className="text-[11px] font-semibold text-[#37003C] uppercase">{cp.sector}</span>
                    <h3 className="text-base font-bold text-[#1D1D1F] mt-0.5">{cp.careerTitle}</h3>
                  </div>
                  <div className="space-y-1 text-xs">
                    <p className="font-semibold text-[#1D1D1F]">Typical Daily Reality:</p>
                    {cp.dailyTasks.map((t, idx) => (
                      <p key={idx} className="text-[#6E6E73]">• {t}</p>
                    ))}
                  </div>
                  <div className="p-3 bg-[#F5F5F7] rounded-xl text-xs space-y-1">
                    <p className="font-semibold text-[#1D1D1F]">Market Pay Reality (Kenya):</p>
                    <p className="font-mono text-[#047857]">{cp.compensationRangeKes}</p>
                    <p className="text-[11px] text-[#6E6E73]">{cp.salarySourceNote}</p>
                  </div>
                  {gap && (
                    <div className="p-3 bg-[#37003C]/5 rounded-xl text-xs space-y-1">
                      <p className="font-bold text-[#37003C]">F35 · Automated Evidence Gap Analysis:</p>
                      <p className="text-[#047857]">Documented matches: {gap.matched.length ? gap.matched.join(', ') : 'None yet'}</p>
                      <p className="text-[#6E6E73]">{gap.gapSummary}</p>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCareerId(cp.id);
                      const firstChoice = bundle?.careerDayScenarios?.[cp.id]?.actions?.[0] || '';
                      setCareerAction(firstChoice);
                    }}
                    className="w-full px-3 py-2 bg-[#37003C] text-white text-xs font-semibold rounded-xl cursor-pointer"
                  >
                    Launch Day-in-the-Life Scenario (F36)
                  </button>
                </div>
              );
            })}
          </div>

          {activeScenario && (
            <div className="apple-card p-6 space-y-4">
              <h3 className="text-sm font-bold text-[#1D1D1F]">
                F36 · Day-in-the-Life Workplace Simulation
              </h3>
              <p className="text-xs text-[#1D1D1F] p-3.5 bg-[#F5F5F7] rounded-xl">{activeScenario.prompt}</p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runAction(
                    () =>
                      submitCareerDayRun(student.id, {
                        careerProfileId: selectedCareerId,
                        chosenAction: careerAction || activeScenario.actions[0],
                        reasoningNotes: careerReasoning,
                      }),
                    'Career simulation judgment evaluated.'
                  );
                  setCareerReasoning('');
                }}
                className="space-y-3"
              >
                <div className="space-y-2">
                  {activeScenario.actions.map((act, idx) => (
                    <label key={idx} className="flex items-start gap-2 text-xs text-[#1D1D1F] cursor-pointer">
                      <input
                        type="radio"
                        name="career_day_act"
                        checked={(careerAction || activeScenario.actions[0]) === act}
                        onChange={() => setCareerAction(act)}
                      />
                      <span>{act}</span>
                    </label>
                  ))}
                </div>
                <textarea
                  required
                  rows={2}
                  value={careerReasoning}
                  onChange={(e) => setCareerReasoning(e.target.value)}
                  placeholder="Explain why you chose this response and what trade-offs matter..."
                  className="w-full px-3 py-2 text-xs bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
                />
                <button type="submit" disabled={busy} className="px-4 py-2 bg-[#37003C] text-white text-xs font-semibold rounded-xl cursor-pointer">
                  Submit Workplace Decision
                </button>
              </form>
              {(bundle?.careerDayRuns || []).slice(0, 3).map((run) => (
                <div key={run.id} className="p-3 bg-[#F5F5F7] rounded-xl text-xs space-y-1">
                  <p className="font-bold">{run.careerTitle}</p>
                  <p className="text-[#047857]">{run.advisoryFeedback}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* F40 & F85: PATHWAY SCENARIO PLANNER & DECISION SIMULATOR */}
      {subTab === 'scenarios_sim' && (
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="apple-card p-6 space-y-4">
            <h3 className="text-sm font-bold text-[#1D1D1F] flex items-center gap-2">
              <Compass className="w-4 h-4 text-[#37003C]" />
              F40 · F85 · Future Pathway &amp; Cost Decision Simulator
            </h3>
            <p className="text-xs text-[#6E6E73]">
              Compare realistic multi-year post-secondary routes, tuition budgets in KES, and non-fragile backup plans. Outcomes depend on real effort and prerequisites — not fixed predictions.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runAction(
                  () =>
                    saveFuturePathwayScenario(student.id, {
                      scenarioName: scenName,
                      primaryRoute,
                      backupRoute,
                      estimatedTotalCostKes: Number(scenCost) || 0,
                      durationYears: Number(scenYears) || 4,
                      keyAssumptions: ['Meets mathematics cluster', 'Applies for KUCCPS / HEF / merit scholarship'],
                      contingencyPlan: scenContingency,
                    }),
                  'Future pathway scenario modeled and saved.'
                );
                setScenName('');
                setPrimaryRoute('');
                setBackupRoute('');
                setScenContingency('');
              }}
              className="space-y-2.5"
            >
              <input required value={scenName} onChange={(e) => setScenName(e.target.value)} placeholder="Scenario Title (e.g., Electrical Engineering vs TVET Mechatronics)" className="w-full px-3 py-2 text-xs bg-[#F5F5F7] border border-black/[0.08] rounded-xl" />
              <input required value={primaryRoute} onChange={(e) => setPrimaryRoute(e.target.value)} placeholder="Primary Academic/Career Route" className="w-full px-3 py-2 text-xs bg-[#F5F5F7] border border-black/[0.08] rounded-xl" />
              <input required value={backupRoute} onChange={(e) => setBackupRoute(e.target.value)} placeholder="Resilient Alternative / Backup Route" className="w-full px-3 py-2 text-xs bg-[#F5F5F7] border border-black/[0.08] rounded-xl" />
              <div className="grid grid-cols-2 gap-2">
                <input type="number" value={scenCost} onChange={(e) => setScenCost(e.target.value)} placeholder="Estimated Total KES" className="px-3 py-2 text-xs font-mono bg-[#F5F5F7] border border-black/[0.08] rounded-xl" />
                <input type="number" step="0.5" value={scenYears} onChange={(e) => setScenYears(e.target.value)} placeholder="Years" className="px-3 py-2 text-xs font-mono bg-[#F5F5F7] border border-black/[0.08] rounded-xl" />
              </div>
              <textarea required rows={2} value={scenContingency} onChange={(e) => setScenContingency(e.target.value)} placeholder="Contingency step if funding or grade threshold shifts" className="w-full px-3 py-2 text-xs bg-[#F5F5F7] border border-black/[0.08] rounded-xl" />
              <button type="submit" disabled={busy} className="px-4 py-2 bg-[#37003C] text-white text-xs font-semibold rounded-xl cursor-pointer">
                Save Pathway Scenario
              </button>
            </form>
          </div>

          <div className="apple-card p-6 space-y-3">
            <h3 className="text-sm font-bold text-[#1D1D1F]">Modeled Scenarios ({bundle?.pathwayScenarios.length || 0})</h3>
            {(bundle?.pathwayScenarios || []).length === 0 ? (
              <p className="text-xs text-[#6E6E73]">No scenarios saved yet. Build one alongside your primary &amp; backup route.</p>
            ) : (
              (bundle?.pathwayScenarios || []).map((sc) => (
                <div key={sc.id} className="p-4 bg-[#F5F5F7] rounded-2xl text-xs space-y-1">
                  <div className="flex justify-between font-bold text-[#1D1D1F]">
                    <span>{sc.scenarioName}</span>
                    <span className="font-mono text-[#37003C]">KES {sc.estimatedTotalCostKes.toLocaleString()} · {sc.durationYears} yrs</span>
                  </div>
                  <p>Primary: {sc.primaryRoute}</p>
                  <p className="text-[#6E6E73]">Backup: {sc.backupRoute}</p>
                  <p className="text-[#047857]">Contingency: {sc.contingencyPlan}</p>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* F37 & F39: SAFEGUARDED APPRENTICESHIPS & VERIFIED MENTORS */}
      {subTab === 'apprenticeships_mentors' && (
        <div className="grid lg:grid-cols-2 gap-6">
          {/* F37 Apprenticeships */}
          <div className="apple-card p-6 space-y-4">
            <h3 className="text-sm font-bold text-[#1D1D1F] flex items-center gap-2">
              <Briefcase className="w-4 h-4 text-[#37003C]" />
              F37 · Safeguarding-Screened Youth Apprenticeships
            </h3>
            <p className="text-xs text-[#6E6E73]">
              Every minor application enforces a two-step safety gate: Linked Guardian Consent followed by Verified School Sign-Off.
            </p>
            <input
              value={apprMotivation}
              onChange={(e) => setApprMotivation(e.target.value)}
              placeholder="Write brief motivation note before clicking Apply..."
              className="w-full px-3 py-2 text-xs bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
            />
            {(bundle?.apprenticeships || []).map((ap) => (
              <div key={ap.id} className="p-4 bg-[#F5F5F7] rounded-2xl text-xs space-y-2">
                <div className="flex justify-between font-bold">
                  <span>{ap.title}</span>
                  <span className="text-[#047857] inline-flex items-center gap-1"><ShieldCheck className="w-3.5 h-3.5" /> Screened</span>
                </div>
                <p className="text-[#6E6E73]">{ap.organization} · {ap.location} · {ap.stipendKes}</p>
                <p>{ap.description}</p>
                <button
                  type="button"
                  onClick={() =>
                    void runAction(
                      () =>
                        applyForApprenticeship(student.id, {
                          listingId: ap.id,
                          motivationNote: apprMotivation || 'Interested in hands-on industry exposure with guardian & school support.',
                        }),
                      'Application queued for Guardian approval.'
                    )
                  }
                  className="px-3 py-1.5 bg-[#37003C] text-white text-[11px] font-semibold rounded-lg cursor-pointer"
                >
                  Apply (Requires Guardian Gate)
                </button>
              </div>
            ))}

            {(bundle?.apprenticeshipApplications || []).map((app) => (
              <div key={app.id} className="p-3 border border-black/[0.08] rounded-xl text-xs space-y-1.5">
                <div className="flex justify-between font-semibold">
                  <span>{app.listingTitle}</span>
                  <span className="uppercase text-[#37003C]">{app.status.replace(/_/g, ' ')}</span>
                </div>
                <div className="flex gap-2">
                  {isGuardian && !app.guardianApproved && (
                    <button
                      type="button"
                      onClick={() => void runAction(() => approveApprenticeship(student.id, app.id, 'guardian'), 'Guardian approval recorded.')}
                      className="px-2.5 py-1 bg-[#047857] text-white text-[11px] rounded-lg cursor-pointer"
                    >
                      Approve (Guardian)
                    </button>
                  )}
                  {isVerifiedStaff && app.guardianApproved && !app.institutionApproved && (
                    <button
                      type="button"
                      onClick={() => void runAction(() => approveApprenticeship(student.id, app.id, 'institution'), 'School institutional sign-off complete.')}
                      className="px-2.5 py-1 bg-[#37003C] text-white text-[11px] rounded-lg cursor-pointer"
                    >
                      Sign Off (Institution)
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* F39 Verified Mentors */}
          <div className="apple-card p-6 space-y-4">
            <h3 className="text-sm font-bold text-[#1D1D1F] flex items-center gap-2">
              <Users className="w-4 h-4 text-[#37003C]" />
              F39 · Safeguarding-Cleared Professional Mentors
            </h3>
            <input
              value={mentorTopic}
              onChange={(e) => setMentorTopic(e.target.value)}
              placeholder="Topic you want guidance on (e.g., Solar Engineering & KUCCPS routes)"
              className="w-full px-3 py-2 text-xs bg-[#F5F5F7] border border-black/[0.08] rounded-xl"
            />
            {(bundle?.mentors || []).map((m) => (
              <div key={m.id} className="p-4 bg-[#F5F5F7] rounded-2xl text-xs space-y-1.5">
                <div className="flex justify-between font-bold">
                  <span>{m.fullName}</span>
                  <span className="text-[#047857]">Safeguarding Cleared</span>
                </div>
                <p className="text-[#37003C] font-medium">{m.profession} · {m.sector}</p>
                <p className="text-[#6E6E73]">{m.bio}</p>
                <button
                  type="button"
                  onClick={() =>
                    void runAction(
                      () =>
                        requestMentorConnection(student.id, {
                          mentorId: m.id,
                          goalTopic: mentorTopic || m.availableTopics[0] || 'Career pathway Q&A',
                        }),
                      'Mentor request sent for Parent/Guardian review.'
                    )
                  }
                  className="px-3 py-1.5 bg-[#37003C] text-white text-[11px] font-semibold rounded-lg cursor-pointer"
                >
                  Request Mentorship
                </button>
              </div>
            ))}

            {(bundle?.mentorConnections || []).map((mc) => (
              <div key={mc.id} className="p-3 border border-black/[0.08] rounded-xl text-xs flex items-center justify-between gap-2">
                <div>
                  <p className="font-semibold">{mc.mentorName} — {mc.goalTopic}</p>
                  <p className="text-[#6E6E73] capitalize">{mc.status.replace(/_/g, ' ')}</p>
                </div>
                {isGuardian && !mc.guardianApproved && (
                  <button
                    type="button"
                    onClick={() => void runAction(() => guardianApproveMentorConnection(student.id, mc.id), 'Mentor connection activated by Guardian.')}
                    className="px-2.5 py-1 bg-[#047857] text-white text-[11px] rounded-lg cursor-pointer"
                  >
                    Approve (Guardian)
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
