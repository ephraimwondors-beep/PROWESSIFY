import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  CheckCircle2,
  Copy,
  Database,
  Flag,
  FlaskConical,
  KeyRound,
  Lightbulb,
  Link2,
  ShoppingBag,
} from 'lucide-react';
import {
  createAbExperiment,
  createResearchHypothesis,
  fetchDeveloperEcosystemBundle,
  mintDeveloperApiKey,
  moderateMarketplaceListing,
  openSystemIncident,
  revokeDeveloperApiKey,
  saveDeveloperIntegration,
  updateAbExperimentStatus,
  updateSystemIncidentStatus,
  upsertFeatureFlag,
} from '../../lib/expansionApiClient';
import { hapticError, hapticSuccess } from '../../lib/haptics';
import type { DeveloperEcosystemBundle, Institution } from '../../types/prowessify';

export type EcosystemSection =
  | 'ecosystem_flags'
  | 'integrations_api'
  | 'incidents_research'
  | 'data_quality';

interface DeveloperEcosystemTabsProps {
  section: EcosystemSection;
  institutions: Institution[];
  onBanner: (msg: string) => void;
}

export const DeveloperEcosystemTabs: React.FC<DeveloperEcosystemTabsProps> = ({
  section,
  institutions,
  onBanner,
}) => {
  const [eco, setEco] = useState<DeveloperEcosystemBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [rawApiKeyBanner, setRawApiKeyBanner] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);

  // Feature Flag form
  const [flagKey, setFlagKey] = useState('phase7_sandbox_preview');
  const [flagDesc, setFlagDesc] = useState('Enable partner sandbox telemetry preview');
  const [flagPct, setFlagPct] = useState('25');
  const [flagEnabled, setFlagEnabled] = useState(true);

  // A/B Experiment form
  const [abKey, setAbKey] = useState('');
  const [abTitle, setAbTitle] = useState('');
  const abFlag = 'adaptive_study_pacing';
  const [abVarA, setAbVarA] = useState('Standard Sequenced Review');
  const [abVarB, setAbVarB] = useState('Adaptive Interleaved Review');
  const [abGuardrail, setAbGuardrail] = useState('Both variants provide full study notes; no learner is disadvantaged.');

  // Integration form
  const [intInstId, setIntInstId] = useState(institutions[0]?.id || 'inst_default');
  const [intProvider, setIntProvider] = useState<'lti_1_3' | 'canvas_lms' | 'moodle' | 'google_classroom' | 'custom_sis_webhook'>('lti_1_3');
  const [intUrl, setIntUrl] = useState('https://lms.school.ac.ke/lti/launch');
  const [intStatus, setIntStatus] = useState<'unconfigured_needs_credentials' | 'sandbox_validated' | 'disabled'>('unconfigured_needs_credentials');
  const [intGuide, setIntGuide] = useState('Configure LTI 1.3 Client ID & JWKS endpoint in school settings.');

  // API key form
  const [keyLabel, setKeyLabel] = useState('National Curriculum Sandbox Partner');
  const [keyScopes, setKeyScopes] = useState('read:opportunities,read:status');

  // Incident form
  const [incTitle, setIncTitle] = useState('');
  const [incSeverity, setIncSeverity] = useState<'minor' | 'major' | 'critical'>('minor');
  const [incSummary, setIncSummary] = useState('');

  // Research hypothesis form
  const [resTitle, setResTitle] = useState('');
  const [resStatement, setResStatement] = useState('');
  const [resStage, setResStage] = useState<'proposed' | 'observing' | 'validated' | 'archived'>('proposed');

  const loadEcosystem = async () => {
    setLoading(true);
    setErrMsg(null);
    try {
      const data = await fetchDeveloperEcosystemBundle();
      setEco(data);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Unable to load platform ecosystem metrics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadEcosystem();
  }, []);

  const exec = async (fn: () => Promise<DeveloperEcosystemBundle>, msg: string) => {
    setErrMsg(null);
    try {
      const updated = await fn();
      setEco(updated);
      hapticSuccess();
      onBanner(msg);
    } catch (err) {
      hapticError();
      setErrMsg(err instanceof Error ? err.message : 'Platform governance action failed.');
    }
  };

  if (loading && !eco) {
    return (
      <div className="bg-[#1D0022] border border-[#37003C] rounded-2xl p-10 text-center text-xs text-white/65">
        Loading private developer ecosystem controls...
      </div>
    );
  }

  if (!eco) {
    return (
      <div className="bg-[#1D0022] border border-[#E90052]/40 rounded-2xl p-6 text-xs text-[#FFB3CA]">
        {errMsg || 'Unable to synchronize ecosystem governance state.'}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {errMsg && (
        <div className="p-3.5 rounded-2xl bg-[#E90052]/15 border border-[#E90052]/40 text-xs text-[#FFB3CA]">
          {errMsg}
        </div>
      )}

      {rawApiKeyBanner && (
        <div className="p-4 rounded-2xl bg-[#00FF85]/12 border border-[#00FF85]/50 text-xs space-y-2">
          <p className="font-bold text-[#00FF85]">
            New Scoped Partner API Key Issued (Shown Once Only — Copy Now)
          </p>
          <div className="flex flex-wrap items-center justify-between gap-2 bg-[#120015] p-3 rounded-xl border border-[#37003C]">
            <code className="font-mono text-sm text-[#00FF85] select-all">{rawApiKeyBanner}</code>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(rawApiKeyBanner);
                setCopiedKey(true);
                hapticSuccess();
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#37003C] text-white rounded-lg cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              {copiedKey ? 'Copied' : 'Copy Key'}
            </button>
          </div>
        </div>
      )}

      {/* SECTION A: FEATURE FLAGS, A/B EXPERIMENTS & MARKETPLACE MODERATION */}
      {section === 'ecosystem_flags' && (
        <div className="space-y-6">
          <div className="grid lg:grid-cols-2 gap-6">
            {/* F95 Feature Flags */}
            <div className="bg-[#1D0022] border border-[#37003C] rounded-2xl p-6 space-y-4">
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <Flag className="w-4 h-4 text-[#00FF85]" />
                Feature Flags &amp; Percentage Rollouts ({eco.featureFlags.length})
              </h2>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void exec(
                    () =>
                      upsertFeatureFlag(flagKey, {
                        description: flagDesc,
                        enabled: flagEnabled,
                        rolloutPercentage: Number(flagPct) || 0,
                      }),
                    `Updated feature flag ${flagKey}.`
                  );
                }}
                className="grid grid-cols-3 gap-2 text-xs pb-3 border-b border-[#37003C]"
              >
                <input
                  type="text"
                  required
                  value={flagKey}
                  onChange={(e) => setFlagKey(e.target.value)}
                  placeholder="flag_key"
                  className="col-span-2 px-3 py-2 bg-[#120015] border border-[#37003C] rounded-xl text-white font-mono"
                />
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={flagPct}
                  onChange={(e) => setFlagPct(e.target.value)}
                  className="px-3 py-2 bg-[#120015] border border-[#37003C] rounded-xl text-white font-mono"
                />
                <input
                  type="text"
                  required
                  value={flagDesc}
                  onChange={(e) => setFlagDesc(e.target.value)}
                  placeholder="Flag purpose"
                  className="col-span-2 px-3 py-2 bg-[#120015] border border-[#37003C] rounded-xl text-white"
                />
                <label className="flex items-center gap-2 text-white/80 px-2">
                  <input
                    type="checkbox"
                    checked={flagEnabled}
                    onChange={(e) => setFlagEnabled(e.target.checked)}
                  />
                  Enabled
                </label>
                <button
                  type="submit"
                  className="col-span-3 py-2 bg-[#00FF85] text-[#240028] font-bold rounded-xl cursor-pointer"
                >
                  Save Feature Flag
                </button>
              </form>
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {eco.featureFlags.map((fl) => (
                  <div key={fl.flagKey} className="p-3 rounded-xl bg-[#120015] border border-[#37003C] text-xs flex justify-between items-center gap-2">
                    <div>
                      <p className="font-mono font-bold text-[#00FF85]">{fl.flagKey}</p>
                      <p className="text-white/70">{fl.description}</p>
                    </div>
                    <span className="font-mono text-white shrink-0">
                      {fl.enabled ? `${fl.rolloutPercentage}% ON` : 'OFF'}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* F96 Ethical A/B Experimentation */}
            <div className="bg-[#1D0022] border border-[#37003C] rounded-2xl p-6 space-y-4">
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <FlaskConical className="w-4 h-4 text-[#00FF85]" />
                Controlled A/B Experimentation ({eco.experiments.length})
              </h2>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void exec(
                    () =>
                      createAbExperiment({
                        experimentKey: abKey,
                        title: abTitle,
                        linkedFlagKey: abFlag,
                        variantA: abVarA,
                        variantB: abVarB,
                        ethicalGuardrailNote: abGuardrail,
                      }),
                    `Launched A/B experiment ${abKey}.`
                  ).then(() => {
                    setAbKey('');
                    setAbTitle('');
                  });
                }}
                className="grid grid-cols-2 gap-2 text-xs pb-3 border-b border-[#37003C]"
              >
                <input
                  type="text"
                  required
                  placeholder="experiment_key"
                  value={abKey}
                  onChange={(e) => setAbKey(e.target.value)}
                  className="px-3 py-2 bg-[#120015] border border-[#37003C] rounded-xl text-white font-mono"
                />
                <input
                  type="text"
                  required
                  placeholder="Experiment title"
                  value={abTitle}
                  onChange={(e) => setAbTitle(e.target.value)}
                  className="px-3 py-2 bg-[#120015] border border-[#37003C] rounded-xl text-white"
                />
                <input
                  type="text"
                  required
                  value={abVarA}
                  onChange={(e) => setAbVarA(e.target.value)}
                  className="px-3 py-2 bg-[#120015] border border-[#37003C] rounded-xl text-white"
                />
                <input
                  type="text"
                  required
                  value={abVarB}
                  onChange={(e) => setAbVarB(e.target.value)}
                  className="px-3 py-2 bg-[#120015] border border-[#37003C] rounded-xl text-white"
                />
                <input
                  type="text"
                  required
                  value={abGuardrail}
                  onChange={(e) => setAbGuardrail(e.target.value)}
                  className="col-span-2 px-3 py-2 bg-[#120015] border border-[#37003C] rounded-xl text-white"
                />
                <button
                  type="submit"
                  className="col-span-2 py-2 bg-[#00FF85] text-[#240028] font-bold rounded-xl cursor-pointer"
                >
                  Create Experiment
                </button>
              </form>
              <div className="space-y-2 max-h-52 overflow-y-auto">
                {eco.experiments.map((ex) => (
                  <div key={ex.id} className="p-3 rounded-xl bg-[#120015] border border-[#37003C] text-xs space-y-1.5">
                    <div className="flex justify-between font-bold">
                      <span className="text-white">{ex.title}</span>
                      <span className="font-mono text-[#00FF85] uppercase">{ex.status}</span>
                    </div>
                    <p className="text-white/65">
                      Cohort A: {ex.variantACount} · Cohort B: {ex.variantBCount} · Guardrail: {ex.ethicalGuardrailNote}
                    </p>
                    <div className="flex gap-2">
                      {ex.status !== 'paused' && (
                        <button
                          type="button"
                          onClick={() =>
                            void exec(() => updateAbExperimentStatus(ex.experimentKey, 'paused'), `Paused ${ex.experimentKey}.`)
                          }
                          className="px-2.5 py-1 bg-[#37003C] text-white rounded-lg cursor-pointer"
                        >
                          Pause
                        </button>
                      )}
                      {ex.status !== 'concluded' && (
                        <button
                          type="button"
                          onClick={() =>
                            void exec(() => updateAbExperimentStatus(ex.experimentKey, 'concluded'), `Concluded ${ex.experimentKey}.`)
                          }
                          className="px-2.5 py-1 bg-[#047857] text-white rounded-lg cursor-pointer"
                        >
                          Conclude
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* F91 Marketplace Moderation Queue */}
          <div className="bg-[#1D0022] border border-[#37003C] rounded-2xl p-6 space-y-4">
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <ShoppingBag className="w-4 h-4 text-[#00FF85]" />
              Educational Resource Marketplace Moderation ({eco.marketplaceListings.length})
            </h2>
            <p className="text-xs text-white/65">
              Commercial listings carry KES pricing metadata; billing checkout remains disabled until a verified payment gateway is connected.
            </p>
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {eco.marketplaceListings.map((item) => (
                <div key={item.id} className="p-3.5 rounded-xl bg-[#120015] border border-[#37003C] text-xs flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-bold text-white">
                      {item.title} ({item.versionTag})
                    </p>
                    <p className="text-white/65">
                      {item.authorName} · {item.institutionName} · {item.licenseType.replace(/_/g, ' ')} ·{' '}
                      {item.priceKes === 0 ? 'KES 0 (OER)' : `KES ${item.priceKes}`}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[#00FF85] uppercase">{item.moderationStatus}</span>
                    {item.moderationStatus !== 'approved' && (
                      <button
                        type="button"
                        onClick={() =>
                          void exec(
                            () =>
                              moderateMarketplaceListing(item.id, {
                                moderationStatus: 'approved',
                                moderatorNote: 'Approved for institutional sharing.',
                              }),
                            `Approved ${item.title}.`
                          )
                        }
                        className="px-3 py-1.5 bg-[#00FF85] text-[#240028] font-bold rounded-lg cursor-pointer"
                      >
                        Approve
                      </button>
                    )}
                    {item.moderationStatus !== 'rejected' && (
                      <button
                        type="button"
                        onClick={() =>
                          void exec(
                            () =>
                              moderateMarketplaceListing(item.id, {
                                moderationStatus: 'rejected',
                                moderatorNote: 'Needs alignment metadata.',
                              }),
                            `Rejected ${item.title}.`
                          )
                        }
                        className="px-3 py-1.5 bg-[#E90052] text-white font-semibold rounded-lg cursor-pointer"
                      >
                        Reject
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SECTION B: INSTITUTIONAL LMS INTEGRATIONS & DEVELOPER API KEYS */}
      {section === 'integrations_api' && (
        <div className="grid lg:grid-cols-2 gap-6">
          {/* F92 Institutional LMS/SIS Integrations */}
          <div className="bg-[#1D0022] border border-[#37003C] rounded-2xl p-6 space-y-4">
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <Link2 className="w-4 h-4 text-[#00FF85]" />
              LMS &amp; SIS Integration Connectors ({eco.integrations.length})
            </h2>
            <p className="text-xs text-white/65">
              Enforces HTTPS-only public endpoint validation (SSRF protected). Unconfigured connectors clearly show setup requirements.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const matched = institutions.find((i) => i.id === intInstId);
                void exec(
                  () =>
                    saveDeveloperIntegration({
                      institutionId: intInstId,
                      institutionName: matched?.name || 'Partner Institution',
                      providerType: intProvider,
                      endpointUrl: intUrl,
                      status: intStatus,
                      setupInstructions: intGuide,
                    }),
                  'Saved institutional LMS/SIS connector.'
                );
              }}
              className="space-y-2.5 text-xs pb-3 border-b border-[#37003C]"
            >
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={intInstId}
                  onChange={(e) => setIntInstId(e.target.value)}
                  className="px-3 py-2 bg-[#120015] border border-[#37003C] rounded-xl text-white"
                >
                  <option value="inst_default">Global Sandbox Institution</option>
                  {institutions.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name}
                    </option>
                  ))}
                </select>
                <select
                  value={intProvider}
                  onChange={(e) =>
                    setIntProvider(
                      e.target.value as 'lti_1_3' | 'canvas_lms' | 'moodle' | 'google_classroom' | 'custom_sis_webhook'
                    )
                  }
                  className="px-3 py-2 bg-[#120015] border border-[#37003C] rounded-xl text-white"
                >
                  <option value="lti_1_3">LTI 1.3 Standard</option>
                  <option value="canvas_lms">Canvas LMS</option>
                  <option value="moodle">Moodle</option>
                  <option value="google_classroom">Google Classroom</option>
                  <option value="custom_sis_webhook">Custom SIS Webhook</option>
                </select>
              </div>
              <input
                type="url"
                required
                value={intUrl}
                onChange={(e) => setIntUrl(e.target.value)}
                placeholder="https://lms.example.edu/lti"
                className="w-full px-3 py-2 bg-[#120015] border border-[#37003C] rounded-xl text-white font-mono"
              />
              <select
                value={intStatus}
                onChange={(e) =>
                  setIntStatus(
                    e.target.value as 'unconfigured_needs_credentials' | 'sandbox_validated' | 'disabled'
                  )
                }
                className="w-full px-3 py-2 bg-[#120015] border border-[#37003C] rounded-xl text-white"
              >
                <option value="unconfigured_needs_credentials">Unconfigured (Needs Partner Credentials)</option>
                <option value="sandbox_validated">Sandbox Validated</option>
                <option value="disabled">Disabled</option>
              </select>
              <input
                type="text"
                required
                value={intGuide}
                onChange={(e) => setIntGuide(e.target.value)}
                className="w-full px-3 py-2 bg-[#120015] border border-[#37003C] rounded-xl text-white"
              />
              <button
                type="submit"
                className="w-full py-2 bg-[#00FF85] text-[#240028] font-bold rounded-xl cursor-pointer"
              >
                Save Connector Config
              </button>
            </form>

            <div className="space-y-2 max-h-52 overflow-y-auto">
              {eco.integrations.map((cfg) => (
                <div key={cfg.id} className="p-3 rounded-xl bg-[#120015] border border-[#37003C] text-xs space-y-1">
                  <div className="flex justify-between font-bold text-white">
                    <span>
                      {cfg.institutionName} · {cfg.providerType}
                    </span>
                    <span className="font-mono text-[#00FF85]">{cfg.status}</span>
                  </div>
                  <p className="font-mono text-white/70 truncate">{cfg.endpointUrl}</p>
                  <p className="text-white/60">{cfg.setupInstructions}</p>
                </div>
              ))}
            </div>
          </div>

          {/* F93 Developer API Portal & Partner Key Management */}
          <div className="bg-[#1D0022] border border-[#37003C] rounded-2xl p-6 space-y-4">
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#00FF85]" />
              Public API Portal &amp; Scoped Keys ({eco.apiKeys.length})
            </h2>
            <div className="p-3 rounded-xl bg-[#120015] border border-[#37003C] text-[11px] font-mono text-white/80 space-y-1">
              <p className="text-[#00FF85]">OpenAPI 3.1 Spec: GET /api/v1/openapi.json</p>
              <p>Sandbox Health: GET /api/v1/sandbox/status (Authorization: Bearer sk_prw_...)</p>
              <p>Verified Opportunities: GET /api/v1/sandbox/opportunities</p>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setErrMsg(null);
                try {
                  const scopes = keyScopes
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean);
                  const res = await mintDeveloperApiKey({ label: keyLabel, scopes });
                  setRawApiKeyBanner(res.rawKey);
                  setEco(res.ecosystem);
                  setCopiedKey(false);
                  hapticSuccess();
                  onBanner(`Issued partner API key: ${keyLabel}`);
                } catch (err) {
                  hapticError();
                  setErrMsg(err instanceof Error ? err.message : 'Unable to issue API key.');
                }
              }}
              className="space-y-2 text-xs pb-3 border-b border-[#37003C]"
            >
              <input
                type="text"
                required
                value={keyLabel}
                onChange={(e) => setKeyLabel(e.target.value)}
                placeholder="Partner app label"
                className="w-full px-3 py-2 bg-[#120015] border border-[#37003C] rounded-xl text-white"
              />
              <input
                type="text"
                required
                value={keyScopes}
                onChange={(e) => setKeyScopes(e.target.value)}
                placeholder="Comma separated scopes"
                className="w-full px-3 py-2 bg-[#120015] border border-[#37003C] rounded-xl text-white font-mono"
              />
              <button
                type="submit"
                className="w-full py-2 bg-[#00FF85] text-[#240028] font-bold rounded-xl cursor-pointer"
              >
                Mint Scoped Partner Key
              </button>
            </form>

            <div className="space-y-2 max-h-48 overflow-y-auto">
              {eco.apiKeys.map((k) => (
                <div key={k.id} className="p-3 rounded-xl bg-[#120015] border border-[#37003C] text-xs flex justify-between items-center gap-2">
                  <div>
                    <p className="font-bold text-white">{k.label}</p>
                    <p className="font-mono text-white/65">
                      {k.keyPrefix}*** · {k.scopes.join(', ')} · {k.status}
                    </p>
                  </div>
                  {k.status === 'active' && (
                    <button
                      type="button"
                      onClick={() =>
                        void exec(() => revokeDeveloperApiKey(k.id), `Revoked API key ${k.label}.`)
                      }
                      className="px-3 py-1.5 bg-[#E90052] text-white font-semibold rounded-lg cursor-pointer shrink-0"
                    >
                      Revoke
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SECTION C: INCIDENTS & RESEARCH OBSERVATORY */}
      {section === 'incidents_research' && (
        <div className="grid lg:grid-cols-2 gap-6">
          {/* F98 System Incidents */}
          <div className="bg-[#1D0022] border border-[#37003C] rounded-2xl p-6 space-y-4">
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <AlertOctagon className="w-4 h-4 text-[#E90052]" />
              System Monitoring &amp; Incident Center ({eco.incidents.length})
            </h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void exec(
                  () =>
                    openSystemIncident({
                      title: incTitle,
                      severity: incSeverity,
                      publicSummary: incSummary,
                    }),
                  'Published system incident notice.'
                ).then(() => {
                  setIncTitle('');
                  setIncSummary('');
                });
              }}
              className="space-y-2 text-xs pb-3 border-b border-[#37003C]"
            >
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  required
                  placeholder="Incident title"
                  value={incTitle}
                  onChange={(e) => setIncTitle(e.target.value)}
                  className="col-span-2 px-3 py-2 bg-[#120015] border border-[#37003C] rounded-xl text-white"
                />
                <select
                  value={incSeverity}
                  onChange={(e) => setIncSeverity(e.target.value as 'minor' | 'major' | 'critical')}
                  className="px-3 py-2 bg-[#120015] border border-[#37003C] rounded-xl text-white"
                >
                  <option value="minor">Minor</option>
                  <option value="major">Major</option>
                  <option value="critical">Critical</option>
                </select>
              </div>
              <input
                type="text"
                required
                placeholder="Public status summary shown on /api/public/status"
                value={incSummary}
                onChange={(e) => setIncSummary(e.target.value)}
                className="w-full px-3 py-2 bg-[#120015] border border-[#37003C] rounded-xl text-white"
              />
              <button
                type="submit"
                className="w-full py-2 bg-[#E90052] text-white font-bold rounded-xl cursor-pointer"
              >
                Open Public Incident Notice
              </button>
            </form>
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {eco.incidents.length === 0 ? (
                <p className="text-xs text-white/60">All platform systems nominal. Zero incidents logged.</p>
              ) : (
                eco.incidents.map((inc) => (
                  <div key={inc.id} className="p-3 rounded-xl bg-[#120015] border border-[#37003C] text-xs space-y-1.5">
                    <div className="flex justify-between font-bold">
                      <span className="text-white">{inc.title}</span>
                      <span className="font-mono uppercase text-[#00FF85]">
                        {inc.severity} · {inc.status}
                      </span>
                    </div>
                    <p className="text-white/75">{inc.publicSummary}</p>
                    {inc.status !== 'resolved' && (
                      <button
                        type="button"
                        onClick={() =>
                          void exec(() => updateSystemIncidentStatus(inc.id, 'resolved'), `Resolved ${inc.title}.`)
                        }
                        className="px-3 py-1 bg-[#00FF85] text-[#240028] font-bold rounded-lg cursor-pointer"
                      >
                        Mark Resolved
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>

          {/* F100 Innovation & Research Observatory */}
          <div className="bg-[#1D0022] border border-[#37003C] rounded-2xl p-6 space-y-4">
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <Lightbulb className="w-4 h-4 text-[#00FF85]" />
              Pedagogy Research &amp; Innovation Pipeline ({eco.hypotheses.length})
            </h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void exec(
                  () =>
                    createResearchHypothesis({
                      title: resTitle,
                      hypothesisStatement: resStatement,
                      stage: resStage,
                    }),
                  'Logged PROWESSIFY research hypothesis.'
                ).then(() => {
                  setResTitle('');
                  setResStatement('');
                });
              }}
              className="space-y-2 text-xs pb-3 border-b border-[#37003C]"
            >
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  required
                  placeholder="Research title"
                  value={resTitle}
                  onChange={(e) => setResTitle(e.target.value)}
                  className="col-span-2 px-3 py-2 bg-[#120015] border border-[#37003C] rounded-xl text-white"
                />
                <select
                  value={resStage}
                  onChange={(e) =>
                    setResStage(e.target.value as 'proposed' | 'observing' | 'validated' | 'archived')
                  }
                  className="px-3 py-2 bg-[#120015] border border-[#37003C] rounded-xl text-white"
                >
                  <option value="proposed">Proposed</option>
                  <option value="observing">Observing</option>
                  <option value="validated">Validated</option>
                  <option value="archived">Archived</option>
                </select>
              </div>
              <input
                type="text"
                required
                placeholder="Pedagogical hypothesis statement..."
                value={resStatement}
                onChange={(e) => setResStatement(e.target.value)}
                className="w-full px-3 py-2 bg-[#120015] border border-[#37003C] rounded-xl text-white"
              />
              <button
                type="submit"
                className="w-full py-2 bg-[#00FF85] text-[#240028] font-bold rounded-xl cursor-pointer"
              >
                Add Research Hypothesis
              </button>
            </form>
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {eco.hypotheses.map((h) => (
                <div key={h.id} className="p-3 rounded-xl bg-[#120015] border border-[#37003C] text-xs space-y-1">
                  <div className="flex justify-between font-bold text-white">
                    <span>{h.title}</span>
                    <span className="font-mono text-[#00FF85] uppercase">{h.stage}</span>
                  </div>
                  <p className="text-white/75">{h.hypothesisStatement}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SECTION D: DATA QUALITY, LIFECYCLE & PLATFORM ECOSYSTEM ANALYTICS */}
      {section === 'data_quality' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="bg-[#1D0022] border border-[#37003C] rounded-2xl p-5">
              <p className="text-xs text-white/60">SQLite Integrity</p>
              <p className="text-xl font-bold font-mono text-[#00FF85] mt-1 uppercase">
                {eco.dataQuality.sqliteIntegrity}
              </p>
            </div>
            <div className="bg-[#1D0022] border border-[#37003C] rounded-2xl p-5">
              <p className="text-xs text-white/60">Students Pending Consent</p>
              <p className="text-2xl font-bold font-mono text-amber-300 mt-1">
                {eco.dataQuality.studentsMissingConsent}
              </p>
            </div>
            <div className="bg-[#1D0022] border border-[#37003C] rounded-2xl p-5">
              <p className="text-xs text-white/60">Pending Educators</p>
              <p className="text-2xl font-bold font-mono text-white mt-1">
                {eco.dataQuality.unverifiedEducators}
              </p>
            </div>
            <div className="bg-[#1D0022] border border-[#37003C] rounded-2xl p-5">
              <p className="text-xs text-white/60">Orphan Records</p>
              <p className="text-2xl font-bold font-mono text-[#00FF85] mt-1">
                {eco.dataQuality.orphanRecordsCount}
              </p>
            </div>
            <div className="bg-[#1D0022] border border-[#37003C] rounded-2xl p-5">
              <p className="text-xs text-white/60">Learning Artifacts</p>
              <p className="text-2xl font-bold font-mono text-[#00FF85] mt-1">
                {eco.analytics.totalLearningArtifacts}
              </p>
            </div>
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            <div className="bg-[#1D0022] border border-[#37003C] rounded-2xl p-6 space-y-3">
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#00FF85]" />
                7-Day Registration Activity
              </h2>
              {eco.analytics.dailySignupsLast7Days.length === 0 ? (
                <p className="text-xs text-white/60">No user signups logged in recent window.</p>
              ) : (
                <div className="space-y-2 text-xs">
                  {eco.analytics.dailySignupsLast7Days.map((d) => (
                    <div key={d.date} className="flex justify-between p-2.5 rounded-xl bg-[#120015] border border-[#37003C]">
                      <span className="font-mono text-white/80">{d.date}</span>
                      <span className="font-mono font-bold text-[#00FF85]">{d.count} signup(s)</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-[#1D0022] border border-[#37003C] rounded-2xl p-6 space-y-3">
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <Database className="w-4 h-4 text-[#00FF85]" />
                Account Lifecycle Summary (F99)
              </h2>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3.5 rounded-xl bg-[#120015] border border-[#37003C]">
                  <p className="text-white/60">Active Accounts</p>
                  <p className="text-lg font-bold font-mono text-[#00FF85] mt-1">{eco.lifecycle.activeAccounts}</p>
                </div>
                <div className="p-3.5 rounded-xl bg-[#120015] border border-[#37003C]">
                  <p className="text-white/60">Suspended</p>
                  <p className="text-lg font-bold font-mono text-[#E90052] mt-1">{eco.lifecycle.suspendedAccounts}</p>
                </div>
                <div className="p-3.5 rounded-xl bg-[#120015] border border-[#37003C]">
                  <p className="text-white/60">Soft-Deleted / Anonymized</p>
                  <p className="text-lg font-bold font-mono text-white mt-1">{eco.lifecycle.softDeletedAccounts}</p>
                </div>
                <div className="p-3.5 rounded-xl bg-[#120015] border border-[#37003C]">
                  <p className="text-white/60">Pending Password Resets</p>
                  <p className="text-lg font-bold font-mono text-amber-300 mt-1">{eco.lifecycle.pendingResetsCount}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void loadEcosystem()}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#37003C] text-white text-xs font-semibold rounded-xl hover:bg-[#4e0056] cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-[#00FF85]" />
                Re-Run Integrity Audit
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
