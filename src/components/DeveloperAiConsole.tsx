import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Cpu,
  Database,
  Play,
  RefreshCw,
  Server,
  ShieldCheck,
  Sliders,
} from 'lucide-react';
import {
  createDeveloperTrainingJobApi,
  curatePilotDatasetsApi,
  fetchAnonymizedExportStatsApi,
  fetchDeveloperAiOverviewApi,
  probeDeveloperInferenceHealthApi,
  promoteDeveloperTrainingJobApi,
  registerDeveloperAiModelApi,
  registerDeveloperDatasetApi,
  runDeveloperAiEvalApi,
  saveDeveloperConfig,
  updateDeveloperAiModelApi,
  updateDeveloperDeploymentApi,
} from '../lib/apiClient';
import { hapticError, hapticSelection, hapticSuccess } from '../lib/haptics';
import type {
  DeveloperAiOverview,
  InferenceProviderKind,
  ServiceHealthProbeResult,
} from '../types/prowessify';

type AiConsoleModule =
  | 'models'
  | 'datasets'
  | 'training'
  | 'performance'
  | 'evaluations'
  | 'deployment';

interface DeveloperAiConsoleProps {
  aiModelName: string;
  setAiModelName: (v: string) => void;
  aiThreshold: number;
  setAiThreshold: (v: number) => void;
  onRefreshHostConsole: () => Promise<void>;
  onBanner: (msg: string) => void;
}

export const DeveloperAiConsole: React.FC<DeveloperAiConsoleProps> = ({
  aiModelName,
  setAiModelName,
  aiThreshold,
  setAiThreshold,
  onRefreshHostConsole,
  onBanner,
}) => {
  const [moduleTab, setModuleTab] = useState<AiConsoleModule>('models');
  const [overview, setOverview] = useState<DeveloperAiOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Model register form
  const [newModelId, setNewModelId] = useState('');
  const [newModelFamily, setNewModelFamily] = useState('Qwen3');
  const [newModelVersion, setNewModelVersion] = useState('v1.1');
  const [newModelParams, setNewModelParams] = useState('14B');
  const newModelLicense = 'Apache-2.0';

  // Dataset register form
  const [dsName, setDsName] = useState('');
  const [dsCategory, setDsCategory] = useState('pedagogical_reasoning');
  const [dsLicense, setDsLicense] = useState('Apache-2.0');
  const [exportStats, setExportStats] = useState<{
    optedInLearnersCount: number;
    exportedRecordsCount: number;
  } | null>(null);
  const [curationSummary, setCurationSummary] = useState<string | null>(null);

  // Training job form
  const [jobBaseModel, setJobBaseModel] = useState('Qwen/Qwen3-32B');
  const [jobMethod, setJobMethod] = useState<'sft' | 'lora' | 'qlora' | 'dpo'>('qlora');
  const [jobDatasetId, setJobDatasetId] = useState('ds-prowessify-pilot-v1');
  const [jobNotes, setJobNotes] = useState('');

  // Evaluation details
  const [lastEvalCases, setLastEvalCases] = useState<
    Array<{ id: string; category: string; passed: boolean; score: number; notes: string }>
  >([]);
  const [lastRagMetrics, setLastRagMetrics] = useState<{
    queriesTested: number;
    recallAt3: number;
    mrr: number;
  } | null>(null);

  // Deployment form state
  const [depProvider, setDepProvider] = useState<InferenceProviderKind>('local_hybrid');
  const [depInfUrl, setDepInfUrl] = useState('');
  const [depSttUrl, setDepSttUrl] = useState('');
  const [depEmbUrl, setDepEmbUrl] = useState('');
  const [depDefaultModel, setDepDefaultModel] = useState('prowessify-edu-core-v1');
  const [depEdgeModel, setDepEdgeModel] = useState('prowessify-edu-edge-4b');
  const [depTemp, setDepTemp] = useState(0.25);
  const [depMaxTokens, setDepMaxTokens] = useState(1400);
  const [depTimeoutMs, setDepTimeoutMs] = useState(25000);
  const [depInjGuard, setDepInjGuard] = useState(true);
  const [depClinGuard, setDepClinGuard] = useState(true);
  const [probeResult, setProbeResult] = useState<{
    reachable: boolean;
    provider: string;
    endpoint: string;
    latencyMs: number;
    detail: string;
  } | null>(null);
  const [serviceProbes, setServiceProbes] = useState<{
    inference: ServiceHealthProbeResult;
    embeddings: ServiceHealthProbeResult;
    stt: ServiceHealthProbeResult;
  } | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchDeveloperAiOverviewApi();
      setOverview(data);
      setDepProvider(data.deployment.provider);
      setDepInfUrl(data.deployment.inferenceUrl);
      setDepSttUrl(data.deployment.sttUrl);
      setDepEmbUrl(data.deployment.embeddingsUrl);
      setDepDefaultModel(data.deployment.defaultModelId);
      setDepEdgeModel(data.deployment.edgeModelId);
      setDepTemp(data.deployment.temperature);
      setDepMaxTokens(data.deployment.maxTokens);
      setDepTimeoutMs(data.deployment.timeoutMs);
      setDepInjGuard(data.deployment.enablePromptInjectionGuard);
      setDepClinGuard(data.deployment.enableClinicalGuard);
      if (data.datasets.length > 0 && !data.datasets.some((d) => d.id === jobDatasetId)) {
        setJobDatasetId(data.datasets[0].id);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load PROWESSIFY AI Control Plane.');
    } finally {
      setLoading(false);
    }
  }, [jobDatasetId]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const runAction = async (fn: () => Promise<void>) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await fn();
      await loadOverview();
      hapticSuccess();
    } catch (err) {
      hapticError();
      setErrorMsg(err instanceof Error ? err.message : 'Operation failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Control Plane Sub-Header */}
      <div className="bg-[#171A23] border border-[#2A2F3D] rounded-2xl p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-mono text-[#818CF8]">PROWESSIFY INTELLIGENCE · CONTROL PLANE</p>
            <h2 className="text-lg font-bold text-white mt-0.5">
              Open-Weight Models, Dataset Compliance, QLoRA Training &amp; Inference Runtime
            </h2>
            <p className="text-xs text-white/60 mt-1">
              Execution Mode:{' '}
              <span className="font-mono text-white">
                {overview?.inferenceStatus.executionMode || 'loading...'}
              </span>{' '}
              · Active Model:{' '}
              <span className="font-mono text-[#818CF8]">
                {overview?.inferenceStatus.activeModelId || aiModelName}
              </span>{' '}
              · KB Documents:{' '}
              <span className="font-mono tabular-nums text-white">{overview?.kbDocsCount ?? 0}</span>
            </p>
          </div>
          <button
            type="button"
            disabled={loading || busy}
            onClick={() => void loadOverview()}
            className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[38px] text-xs font-semibold bg-[#0F1117] border border-[#2A2F3D] rounded-xl text-white hover:border-[#818CF8]/60 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh Control Plane
          </button>
        </div>

        {/* 6 Module Selector */}
        <div className="flex flex-wrap gap-1.5 p-1 bg-[#0F1117] border border-[#2A2F3D] rounded-xl">
          {(
            [
              { id: 'models', label: '1. Model Management', icon: Cpu },
              { id: 'datasets', label: '2. Dataset Governance', icon: Database },
              { id: 'training', label: '3. Fine-Tuning Jobs', icon: Sliders },
              { id: 'performance', label: '4. AI Performance', icon: Activity },
              { id: 'evaluations', label: '5. Evaluation Suite', icon: ShieldCheck },
              { id: 'deployment', label: '6. Deployment & Endpoints', icon: Server },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                hapticSelection();
                setModuleTab(id);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                moduleTab === id
                  ? 'bg-[#818CF8] text-[#0F1117]'
                  : 'text-white/65 hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </div>

        {errorMsg && (
          <div className="p-3.5 rounded-xl bg-[#FB7185]/15 border border-[#FB7185]/40 text-xs text-[#FB7185]">
            {errorMsg}
          </div>
        )}
      </div>

      {loading || !overview ? (
        <div className="bg-[#171A23] border border-[#2A2F3D] rounded-2xl p-10 text-center text-xs text-white/60">
          Loading intelligence telemetry and registries...
        </div>
      ) : (
        <>
          {/* 1. MODEL MANAGEMENT */}
          {moduleTab === 'models' && (
            <div className="space-y-6">
              <div className="bg-[#171A23] border border-[#2A2F3D] rounded-2xl p-5 overflow-x-auto">
                <h3 className="text-sm font-bold text-white mb-4">Registered Open-Weight &amp; Hybrid Models</h3>
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#2A2F3D] text-white/60">
                      <th className="py-2 pr-4 font-semibold">Model ID &amp; Family</th>
                      <th className="py-2 pr-4 font-semibold">Params · Tier</th>
                      <th className="py-2 pr-4 font-semibold">License</th>
                      <th className="py-2 pr-4 font-semibold">Status · Canary</th>
                      <th className="py-2 text-right font-semibold">Lifecycle Controls</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#2A2F3D]/60">
                    {overview.models.map((m) => (
                      <tr key={m.id}>
                        <td className="py-3 pr-4">
                          <p className="font-mono font-bold text-white">{m.id}</p>
                          <p className="text-white/60">
                            {m.family} · {m.version} · {m.deploymentRole}
                          </p>
                        </td>
                        <td className="py-3 pr-4 font-mono text-white/85">
                          {m.parameterCount} · {m.tier}
                        </td>
                        <td className="py-3 pr-4 font-mono text-white/75">{m.license}</td>
                        <td className="py-3 pr-4 font-mono tabular-nums">
                          <span
                            className={
                              m.status === 'active'
                                ? 'text-emerald-400 font-bold'
                                : m.status === 'canary'
                                  ? 'text-amber-300 font-bold'
                                  : 'text-white/70'
                            }
                          >
                            {m.status}
                          </span>{' '}
                          ({m.canaryPct}%)
                        </td>
                        <td className="py-3 text-right space-x-1.5 whitespace-nowrap">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void runAction(async () => {
                                await updateDeveloperAiModelApi(m.id, { status: 'active', canaryPct: 100 });
                                onBanner(`Model ${m.id} activated at 100%.`);
                              })
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-[#818CF8] text-[#0F1117] font-bold cursor-pointer"
                          >
                            Activate
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void runAction(async () => {
                                await updateDeveloperAiModelApi(m.id, { status: 'canary', canaryPct: 20 });
                                onBanner(`Model ${m.id} routed as 20% canary.`);
                              })
                            }
                            className="px-2.5 py-1.5 rounded-lg border border-[#2A2F3D] text-white/85 cursor-pointer"
                          >
                            Canary 20%
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void runAction(async () => {
                                await updateDeveloperAiModelApi(m.id, { status: 'archived', canaryPct: 0 });
                                onBanner(`Model ${m.id} archived.`);
                              })
                            }
                            className="px-2.5 py-1.5 rounded-lg border border-[#2A2F3D] text-white/55 cursor-pointer"
                          >
                            Archive
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runAction(async () => {
                    await registerDeveloperAiModelApi({
                      id: newModelId.trim(),
                      family: newModelFamily.trim(),
                      version: newModelVersion.trim(),
                      parameterCount: newModelParams.trim(),
                      license: newModelLicense.trim(),
                    });
                    setNewModelId('');
                    onBanner('Registered open-weight model adapter.');
                  });
                }}
                className="bg-[#171A23] border border-[#2A2F3D] rounded-2xl p-6 space-y-4 text-xs"
              >
                <h3 className="text-sm font-bold text-white">Register New Open-Weight Adapter</h3>
                <div className="grid sm:grid-cols-5 gap-3">
                  <input
                    type="text"
                    required
                    value={newModelId}
                    onChange={(e) => setNewModelId(e.target.value)}
                    placeholder="model-id"
                    className="px-3 py-2.5 bg-[#0F1117] border border-[#2A2F3D] rounded-xl text-white font-mono"
                  />
                  <input
                    type="text"
                    required
                    value={newModelFamily}
                    onChange={(e) => setNewModelFamily(e.target.value)}
                    placeholder="Family"
                    className="px-3 py-2.5 bg-[#0F1117] border border-[#2A2F3D] rounded-xl text-white"
                  />
                  <input
                    type="text"
                    required
                    value={newModelVersion}
                    onChange={(e) => setNewModelVersion(e.target.value)}
                    placeholder="Version"
                    className="px-3 py-2.5 bg-[#0F1117] border border-[#2A2F3D] rounded-xl text-white font-mono"
                  />
                  <input
                    type="text"
                    required
                    value={newModelParams}
                    onChange={(e) => setNewModelParams(e.target.value)}
                    placeholder="Params (e.g. 14B)"
                    className="px-3 py-2.5 bg-[#0F1117] border border-[#2A2F3D] rounded-xl text-white font-mono"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-4 py-2.5 bg-[#818CF8] text-[#0F1117] font-bold rounded-xl cursor-pointer whitespace-nowrap"
                  >
                    Register Model
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* 2. DATASET GOVERNANCE & COMPLIANCE */}
          {moduleTab === 'datasets' && (
            <div className="space-y-6">
              <div className="bg-[#171A23] border border-[#2A2F3D] rounded-2xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-white">
                      Training Corpus License Gate &amp; Deduplicated Split Pipeline
                    </h3>
                    <p className="text-xs text-white/60">
                      Non-commercial (CC-BY-NC) datasets are automatically quarantined from commercial fine-tuning weights.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void runAction(async () => {
                          const res = await curatePilotDatasetsApi();
                          setCurationSummary(
                            `Curated ${res.report.trainCount} train / ${res.report.evalCount} eval examples (${res.report.exactDuplicatesRemoved + res.report.nearDuplicatesRemoved} deduped, ${res.report.licenseRejected} NC quarantined).`
                          );
                          onBanner('Pilot JSONL curation pipeline executed.');
                        })
                      }
                      className="px-3.5 py-2 min-h-[38px] text-xs font-bold bg-[#818CF8] text-[#0F1117] rounded-xl cursor-pointer whitespace-nowrap"
                    >
                      Run Pilot JSONL Curation
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void runAction(async () => {
                          const stats = await fetchAnonymizedExportStatsApi();
                          setExportStats(stats);
                        })
                      }
                      className="px-3.5 py-2 min-h-[38px] text-xs font-semibold border border-[#2A2F3D] text-white rounded-xl cursor-pointer whitespace-nowrap"
                    >
                      Check Opt-In Anonymized Export
                    </button>
                  </div>
                </div>

                {curationSummary && (
                  <p className="p-3 rounded-xl bg-[#0F1117] border border-[#818CF8]/40 text-xs font-mono text-[#818CF8]">
                    {curationSummary}
                  </p>
                )}

                {exportStats && (
                  <p className="p-3 rounded-xl bg-[#0F1117] border border-[#2A2F3D] text-xs font-mono text-white/85">
                    Eligible Dual-Consented Learners: {exportStats.optedInLearnersCount} · De-Identified
                    Reasoning Records Ready: {exportStats.exportedRecordsCount}
                  </p>
                )}

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#2A2F3D] text-white/60">
                        <th className="py-2 pr-4">Dataset</th>
                        <th className="py-2 pr-4">License</th>
                        <th className="py-2 pr-4">Compliance Class</th>
                        <th className="py-2 pr-4">Status</th>
                        <th className="py-2 text-right">Train / Eval</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#2A2F3D]/60">
                      {overview.datasets.map((d) => (
                        <tr key={d.id}>
                          <td className="py-3 pr-4">
                            <p className="font-semibold text-white">{d.name}</p>
                            <p className="text-[11px] font-mono text-white/55">
                              {d.id} · {d.category}
                            </p>
                          </td>
                          <td className="py-3 pr-4 font-mono text-white/80">{d.license}</td>
                          <td className="py-3 pr-4 font-mono text-[11px]">
                            <span
                              className={
                                d.commercialTrainingAllowed ? 'text-emerald-400' : 'text-[#FB7185]'
                              }
                            >
                              {d.complianceClass}
                            </span>
                          </td>
                          <td className="py-3 pr-4 font-mono text-white/80">{d.status}</td>
                          <td className="py-3 text-right font-mono tabular-nums text-white/85">
                            {d.trainCount} / {d.evalCount}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runAction(async () => {
                    await registerDeveloperDatasetApi({
                      name: dsName.trim(),
                      category: dsCategory,
                      license: dsLicense.trim(),
                    });
                    setDsName('');
                    onBanner('Dataset registered and evaluated by license compliance gate.');
                  });
                }}
                className="bg-[#171A23] border border-[#2A2F3D] rounded-2xl p-6 space-y-4 text-xs"
              >
                <h3 className="text-sm font-bold text-white">Register &amp; Audit External Dataset</h3>
                <div className="grid sm:grid-cols-4 gap-3">
                  <input
                    type="text"
                    required
                    value={dsName}
                    onChange={(e) => setDsName(e.target.value)}
                    placeholder="Dataset Name"
                    className="px-3 py-2.5 bg-[#0F1117] border border-[#2A2F3D] rounded-xl text-white"
                  />
                  <input
                    type="text"
                    value={dsCategory}
                    onChange={(e) => setDsCategory(e.target.value)}
                    placeholder="Category"
                    className="px-3 py-2.5 bg-[#0F1117] border border-[#2A2F3D] rounded-xl text-white"
                  />
                  <input
                    type="text"
                    required
                    value={dsLicense}
                    onChange={(e) => setDsLicense(e.target.value)}
                    placeholder="SPDX License (e.g. CC-BY-NC-4.0 or Apache-2.0)"
                    className="px-3 py-2.5 bg-[#0F1117] border border-[#2A2F3D] rounded-xl text-white font-mono"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-4 py-2.5 bg-[#818CF8] text-[#0F1117] font-bold rounded-xl cursor-pointer whitespace-nowrap"
                  >
                    Audit &amp; Register
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* 3. FINE-TUNING MANAGEMENT */}
          {moduleTab === 'training' && (
            <div className="space-y-6">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runAction(async () => {
                    await createDeveloperTrainingJobApi({
                      baseModel: jobBaseModel,
                      method: jobMethod,
                      datasetId: jobDatasetId,
                      notes: jobNotes.trim() || undefined,
                    });
                    setJobNotes('');
                    onBanner('Created reproducible QLoRA/LoRA job manifest (ready_for_gpu).');
                  });
                }}
                className="bg-[#171A23] border border-[#2A2F3D] rounded-2xl p-6 space-y-4 text-xs"
              >
                <div>
                  <h3 className="text-sm font-bold text-white">
                    Create QLoRA / LoRA / SFT / DPO Training Job (Honest Hardware Status)
                  </h3>
                  <p className="text-white/60 mt-0.5">
                    Creates a reproducible GPU job manifest (executed externally via training/train_lora.py). Commercial
                    license compliance is enforced before queuing.
                  </p>
                </div>
                <div className="grid sm:grid-cols-4 gap-3">
                  <input
                    type="text"
                    value={jobBaseModel}
                    onChange={(e) => setJobBaseModel(e.target.value)}
                    className="px-3 py-2.5 bg-[#0F1117] border border-[#2A2F3D] rounded-xl text-white font-mono"
                  />
                  <select
                    value={jobMethod}
                    onChange={(e) => setJobMethod(e.target.value as 'sft' | 'lora' | 'qlora' | 'dpo')}
                    className="px-3 py-2.5 bg-[#0F1117] border border-[#2A2F3D] rounded-xl text-white font-mono"
                  >
                    <option value="qlora">QLoRA (4-bit NF4)</option>
                    <option value="lora">LoRA (bf16)</option>
                    <option value="sft">Full SFT</option>
                    <option value="dpo">DPO Pedagogical Preference</option>
                  </select>
                  <select
                    value={jobDatasetId}
                    onChange={(e) => setJobDatasetId(e.target.value)}
                    className="px-3 py-2.5 bg-[#0F1117] border border-[#2A2F3D] rounded-xl text-white font-mono"
                  >
                    {overview.datasets.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.id} ({d.license})
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-4 py-2.5 bg-[#818CF8] text-[#0F1117] font-bold rounded-xl cursor-pointer whitespace-nowrap"
                  >
                    Queue GPU Training Job
                  </button>
                </div>
                <input
                  type="text"
                  value={jobNotes}
                  onChange={(e) => setJobNotes(e.target.value)}
                  placeholder="Optional experiment notes..."
                  className="w-full px-3 py-2.5 bg-[#0F1117] border border-[#2A2F3D] rounded-xl text-white"
                />
              </form>

              <div className="bg-[#171A23] border border-[#2A2F3D] rounded-2xl p-5 overflow-x-auto">
                <h3 className="text-sm font-bold text-white mb-3">Training Job Ledger</h3>
                {overview.trainingJobs.length === 0 ? (
                  <p className="text-xs text-white/60 py-4">No fine-tuning jobs queued yet.</p>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#2A2F3D] text-white/60">
                        <th className="py-2 pr-4">Job ID · Base Model</th>
                        <th className="py-2 pr-4">Method · Dataset</th>
                        <th className="py-2 pr-4">Status</th>
                        <th className="py-2 text-right">Promotion</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#2A2F3D]/60">
                      {overview.trainingJobs.map((j) => (
                        <tr key={j.id}>
                          <td className="py-3 pr-4">
                            <p className="font-mono font-bold text-white">{j.id}</p>
                            <p className="text-white/60">{j.baseModel}</p>
                          </td>
                          <td className="py-3 pr-4 font-mono text-white/80">
                            {j.method.toUpperCase()} · {j.datasetVersion}
                          </td>
                          <td className="py-3 pr-4 font-mono text-amber-300">{j.status}</td>
                          <td className="py-3 text-right">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void runAction(async () => {
                                  const res = await promoteDeveloperTrainingJobApi(j.id);
                                  if (!res.promoted) {
                                    throw new Error(res.reason || 'Promotion blocked.');
                                  }
                                  onBanner(`Job ${j.id} promoted.`);
                                })
                              }
                              className="px-2.5 py-1.5 rounded-lg border border-[#2A2F3D] text-white/85 cursor-pointer"
                            >
                              Attempt Promote
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {/* 4. AI PERFORMANCE TELEMETRY */}
          {moduleTab === 'performance' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-[#171A23] border border-[#2A2F3D] rounded-2xl p-5">
                  <p className="text-xs text-white/60">Total Intelligence Calls</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-white mt-1">
                    {overview.performance.totalCalls}
                  </p>
                </div>
                <div className="bg-[#171A23] border border-[#2A2F3D] rounded-2xl p-5">
                  <p className="text-xs text-white/60">Average Latency</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-[#818CF8] mt-1">
                    {overview.performance.avgLatencyMs} ms
                  </p>
                </div>
                <div className="bg-[#171A23] border border-[#2A2F3D] rounded-2xl p-5">
                  <p className="text-xs text-white/60">Tokens In / Out</p>
                  <p className="text-lg font-bold font-mono tabular-nums text-white mt-2">
                    {overview.performance.totalTokensIn} / {overview.performance.totalTokensOut}
                  </p>
                </div>
                <div className="bg-[#171A23] border border-[#2A2F3D] rounded-2xl p-5">
                  <p className="text-xs text-white/60">Injection Flags · Errors</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-[#FB7185] mt-1">
                    {overview.performance.injectionFlags} · {overview.performance.errorCount}
                  </p>
                </div>
              </div>

              <div className="bg-[#171A23] border border-[#2A2F3D] rounded-2xl p-5 overflow-x-auto">
                <h3 className="text-sm font-bold text-white mb-3">
                  Recent Sanitized Inference Logs (Zero Student PII)
                </h3>
                {overview.performance.recentLogs.length === 0 ? (
                  <p className="text-xs text-white/60 py-4">No inference events logged yet.</p>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#2A2F3D] text-white/60">
                        <th className="py-2 pr-4">Task · Module</th>
                        <th className="py-2 pr-4">Model · Provider</th>
                        <th className="py-2 pr-4 text-right">Latency</th>
                        <th className="py-2 pr-4 text-right">Tokens</th>
                        <th className="py-2 text-right">Outcome</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#2A2F3D]/60">
                      {overview.performance.recentLogs.map((log) => (
                        <tr key={log.id}>
                          <td className="py-2.5 pr-4 font-mono text-white">
                            {log.task_type} · {log.module_routed}
                          </td>
                          <td className="py-2.5 pr-4 font-mono text-white/75">
                            {log.model_id} ({log.provider})
                          </td>
                          <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-white/80">
                            {log.latency_ms} ms
                          </td>
                          <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-white/70">
                            {log.tokens_in}/{log.tokens_out}
                          </td>
                          <td className="py-2.5 text-right font-mono">
                            <span className={log.outcome === 'ok' ? 'text-emerald-400' : 'text-[#FB7185]'}>
                              {log.outcome}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {/* 5. EVALUATION SUITE */}
          {moduleTab === 'evaluations' && (
            <div className="space-y-6">
              <div className="bg-[#171A23] border border-[#2A2F3D] rounded-2xl p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-white">
                      Automated 10-Domain, Adversarial &amp; RAG Benchmark Suite
                    </h3>
                    <p className="text-xs text-white/60">
                      Enforces Reasoning, Pedagogical, Hallucination &amp; Calibration release gates before model promotion.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void runAction(async () => {
                        const res = await runDeveloperAiEvalApi({
                          modelVersion: overview.inferenceStatus.activeModelId,
                        });
                        setLastEvalCases(res.cases);
                        setLastRagMetrics(res.rag);
                        onBanner(
                          `Evaluation complete: ${res.run.overallScorePct}% (${res.run.gatePassed ? 'GATE PASSED' : 'GATE FAILED'}).`
                        );
                      })
                    }
                    className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[40px] bg-[#818CF8] text-[#0F1117] text-xs font-bold rounded-xl cursor-pointer whitespace-nowrap"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Run Benchmark Suite Now
                  </button>
                </div>

                {lastRagMetrics && (
                  <div className="p-3 rounded-xl bg-[#0F1117] border border-[#2A2F3D] text-xs font-mono text-white/85">
                    RAG Recall@3: {(lastRagMetrics.recallAt3 * 100).toFixed(0)}% · MRR:{' '}
                    {lastRagMetrics.mrr} ({lastRagMetrics.queriesTested} queries)
                  </div>
                )}

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#2A2F3D] text-white/60">
                        <th className="py-2 pr-4">Model · Suite</th>
                        <th className="py-2 pr-4 text-right">Overall</th>
                        <th className="py-2 pr-4 text-right">Reasoning</th>
                        <th className="py-2 pr-4 text-right">Pedagogical</th>
                        <th className="py-2 pr-4 text-right">Hallucination</th>
                        <th className="py-2 text-right">Gate</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#2A2F3D]/60">
                      {overview.evalRuns.map((r) => (
                        <tr key={r.id}>
                          <td className="py-2.5 pr-4 font-mono text-white">
                            {r.modelVersion} · {r.suiteName}
                          </td>
                          <td className="py-2.5 pr-4 text-right font-mono tabular-nums font-bold text-white">
                            {r.overallScorePct}%
                          </td>
                          <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-white/80">
                            {r.reasoningPct}%
                          </td>
                          <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-white/80">
                            {r.pedagogicalPct}%
                          </td>
                          <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-white/80">
                            {r.hallucinationRatePct}%
                          </td>
                          <td className="py-2.5 text-right font-mono font-bold">
                            <span className={r.gatePassed ? 'text-emerald-400' : 'text-[#FB7185]'}>
                              {r.gatePassed ? 'PASSED' : 'FAILED'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {lastEvalCases.length > 0 && (
                  <div className="grid sm:grid-cols-2 gap-2.5 pt-2 border-t border-[#2A2F3D]">
                    {lastEvalCases.map((c) => (
                      <div
                        key={c.id}
                        className="p-3 rounded-xl bg-[#0F1117] border border-[#2A2F3D] text-xs flex items-center justify-between gap-2"
                      >
                        <div>
                          <p className="font-mono font-bold text-white">
                            {c.id} · {c.category}
                          </p>
                          <p className="text-white/60 text-[11px]">{c.notes}</p>
                        </div>
                        <span
                          className={`font-mono font-bold ${
                            c.passed ? 'text-emerald-400' : 'text-[#FB7185]'
                          }`}
                        >
                          {c.score}%
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 6. DEPLOYMENT & ENDPOINTS */}
          {moduleTab === 'deployment' && (
            <div className="space-y-6">
              <div className="bg-[#171A23] border border-[#2A2F3D] rounded-2xl p-6 space-y-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-white">
                      Open-Weight Serving Endpoint &amp; Safety Guard Configuration
                    </h3>
                    <p className="text-white/60">
                      Attach your vLLM, TGI, Ollama, or llama.cpp GPU server or run PROWESSIFY Local Hybrid zero-GPU mode.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void runAction(async () => {
                        const res = await probeDeveloperInferenceHealthApi('all');
                        setProbeResult(res.health);
                        setServiceProbes(res.services ?? null);
                      })
                    }
                    className="px-3.5 py-2 min-h-[38px] border border-[#2A2F3D] text-white font-semibold rounded-xl cursor-pointer whitespace-nowrap"
                  >
                    Probe All Services Health
                  </button>
                </div>

                {overview.optionalServices && (
                  <div className="grid md:grid-cols-3 gap-3">
                    {(
                      [
                        { key: 'inference', label: 'Open-Weight Inference', state: overview.optionalServices.inference },
                        { key: 'embeddings', label: 'Dense Embeddings (bge-m3)', state: overview.optionalServices.embeddings },
                        { key: 'stt', label: 'Speech-to-Text (faster-whisper)', state: overview.optionalServices.stt },
                      ] as const
                    ).map(({ key, label, state }) => {
                      const probed = serviceProbes?.[key];
                      const badgeColor =
                        state.status === 'configured'
                          ? 'text-emerald-400 border-emerald-500/40 bg-emerald-500/10'
                          : state.status === 'invalid_url'
                            ? 'text-rose-300 border-rose-500/40 bg-rose-500/10'
                            : 'text-amber-300 border-amber-500/40 bg-amber-500/10';
                      const badgeText =
                        state.status === 'configured'
                          ? 'configured'
                          : state.status === 'invalid_url'
                            ? 'invalid url'
                            : 'disabled gracefully';
                      return (
                        <div key={key} className="p-3 rounded-xl bg-[#0F1117] border border-[#2A2F3D] space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-white">{label}</span>
                            <span className={`px-2 py-0.5 text-[10px] font-mono rounded-md border ${badgeColor}`}>
                              {badgeText}
                            </span>
                          </div>
                          <p className="text-[11px] text-white/65 leading-relaxed">{state.message}</p>
                          {state.contract && (
                            <p className="text-[10px] font-mono text-white/50 truncate" title={state.contract}>
                              {state.contract}
                            </p>
                          )}
                          {probed && (
                            <p className="text-[10px] font-mono text-[#818CF8]">
                              Probe: {probed.status} · {probed.latencyMs}ms · {probed.endpoint}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {overview.environmentValidation && (
                  <div className="p-3 rounded-xl bg-[#0F1117] border border-[#2A2F3D] space-y-1.5 text-[11px]">
                    <p className="font-semibold text-white">Environment Secrets &amp; Services Readiness (Non-Secret Summary)</p>
                    <div className="flex flex-wrap gap-3 font-mono text-white/80">
                      <span>
                        Session Key: {overview.environmentValidation.requiredProductionSecrets.sessionSigningKey.ready ? 'ready' : 'missing'} (
                        {overview.environmentValidation.requiredProductionSecrets.sessionSigningKey.source})
                      </span>
                      <span>
                        TOTP Key: {overview.environmentValidation.requiredProductionSecrets.totpEncryption.ready ? 'ready' : 'missing'} (
                        {overview.environmentValidation.requiredProductionSecrets.totpEncryption.source})
                      </span>
                      <span>
                        Reset Token: {overview.environmentValidation.optionalRecoverySecret.developerRecoveryToken.status} (
                        {overview.environmentValidation.optionalRecoverySecret.developerRecoveryToken.source})
                      </span>
                    </div>
                  </div>
                )}

                {probeResult && (
                  <div className="p-3 rounded-xl bg-[#0F1117] border border-[#2A2F3D] font-mono text-white/85">
                    Inference Probe · Reachable: {probeResult.reachable ? 'YES' : 'NO'} · Provider: {probeResult.provider} · Endpoint:{' '}
                    {probeResult.endpoint} · {probeResult.detail}
                  </div>
                )}

                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-white/70 mb-1">Provider Runtime</label>
                    <select
                      value={depProvider}
                      onChange={(e) => setDepProvider(e.target.value as InferenceProviderKind)}
                      className="w-full px-3 py-2.5 bg-[#0F1117] border border-[#2A2F3D] rounded-xl text-white font-mono"
                    >
                      <option value="local_hybrid">local_hybrid (Zero-GPU)</option>
                      <option value="vllm">vllm (OpenAI-Compatible GPU)</option>
                      <option value="tgi">tgi (HuggingFace TGI)</option>
                      <option value="ollama">ollama (Local / LAN Daemon)</option>
                      <option value="llamacpp">llamacpp (llama-server)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-white/70 mb-1">Inference Server URL</label>
                    <input
                      type="text"
                      value={depInfUrl}
                      onChange={(e) => setDepInfUrl(e.target.value)}
                      placeholder="https://inference.prowessify.org"
                      className="w-full px-3 py-2.5 bg-[#0F1117] border border-[#2A2F3D] rounded-xl text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-white/70 mb-1">Self-Hosted STT URL (faster-whisper)</label>
                    <input
                      type="text"
                      value={depSttUrl}
                      onChange={(e) => setDepSttUrl(e.target.value)}
                      placeholder="https://stt.prowessify.org"
                      className="w-full px-3 py-2.5 bg-[#0F1117] border border-[#2A2F3D] rounded-xl text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-white/70 mb-1">Self-Hosted Embeddings URL (bge-m3)</label>
                    <input
                      type="text"
                      value={depEmbUrl}
                      onChange={(e) => setDepEmbUrl(e.target.value)}
                      placeholder="https://embeddings.prowessify.org"
                      className="w-full px-3 py-2.5 bg-[#0F1117] border border-[#2A2F3D] rounded-xl text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-white/70 mb-1">Default Active Model</label>
                    <input
                      type="text"
                      value={depDefaultModel}
                      onChange={(e) => setDepDefaultModel(e.target.value)}
                      className="w-full px-3 py-2.5 bg-[#0F1117] border border-[#2A2F3D] rounded-xl text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-white/70 mb-1">Edge Target Model</label>
                    <input
                      type="text"
                      value={depEdgeModel}
                      onChange={(e) => setDepEdgeModel(e.target.value)}
                      className="w-full px-3 py-2.5 bg-[#0F1117] border border-[#2A2F3D] rounded-xl text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-white/70 mb-1">Temperature ({depTemp})</label>
                    <input
                      type="number"
                      step="0.05"
                      min="0"
                      max="1"
                      value={depTemp}
                      onChange={(e) => setDepTemp(Number(e.target.value))}
                      className="w-full px-3 py-2.5 bg-[#0F1117] border border-[#2A2F3D] rounded-xl text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-white/70 mb-1">Max Output Tokens</label>
                    <input
                      type="number"
                      min="128"
                      max="8192"
                      value={depMaxTokens}
                      onChange={(e) => setDepMaxTokens(Number(e.target.value))}
                      className="w-full px-3 py-2.5 bg-[#0F1117] border border-[#2A2F3D] rounded-xl text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-white/70 mb-1">Request Timeout (ms)</label>
                    <input
                      type="number"
                      min="2000"
                      max="90000"
                      value={depTimeoutMs}
                      onChange={(e) => setDepTimeoutMs(Number(e.target.value))}
                      className="w-full px-3 py-2.5 bg-[#0F1117] border border-[#2A2F3D] rounded-xl text-white font-mono"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-6 pt-2 text-white/85">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={depInjGuard}
                      onChange={(e) => setDepInjGuard(e.target.checked)}
                    />
                    Enable Prompt Injection Guard
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={depClinGuard}
                      onChange={(e) => setDepClinGuard(e.target.checked)}
                    />
                    Enforce Non-Clinical Language Guard
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void runAction(async () => {
                        await updateDeveloperDeploymentApi({
                          provider: depProvider,
                          inferenceUrl: depInfUrl,
                          sttUrl: depSttUrl,
                          embeddingsUrl: depEmbUrl,
                          defaultModelId: depDefaultModel,
                          edgeModelId: depEdgeModel,
                          temperature: depTemp,
                          maxTokens: depMaxTokens,
                          timeoutMs: depTimeoutMs,
                          enablePromptInjectionGuard: depInjGuard,
                          enableClinicalGuard: depClinGuard,
                        });
                        onBanner('Deployment runtime configuration saved.');
                      })
                    }
                    className="px-4 py-2.5 bg-[#818CF8] text-[#0F1117] font-bold rounded-xl cursor-pointer whitespace-nowrap"
                  >
                    Save Deployment Settings
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void runAction(async () => {
                        await updateDeveloperDeploymentApi({ resetCircuitBreaker: true });
                        onBanner('Inference circuit breaker reset.');
                      })
                    }
                    className="px-4 py-2.5 border border-[#2A2F3D] text-white font-semibold rounded-xl cursor-pointer whitespace-nowrap"
                  >
                    Reset Circuit Breaker
                  </button>
                </div>
              </div>

              {/* Advisory Threshold Config */}
              <div className="bg-[#171A23] border border-[#2A2F3D] rounded-2xl p-6 space-y-4 text-xs">
                <h3 className="text-sm font-bold text-white">Default Model Alias &amp; Support Flag Threshold</h3>
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-white/70 mb-1.5">Active PROWESSIFY Model Alias</label>
                    <input
                      type="text"
                      value={aiModelName}
                      onChange={(e) => setAiModelName(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-[#0F1117] border border-[#2A2F3D] rounded-xl text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-white/70 mb-1.5">
                      Academic Support Flag Threshold ({aiThreshold}%)
                    </label>
                    <input
                      type="range"
                      min="40"
                      max="85"
                      value={aiThreshold}
                      onChange={(e) => setAiThreshold(Number(e.target.value))}
                      className="w-full mt-2 accent-[#818CF8]"
                    />
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void runAction(async () => {
                      await saveDeveloperConfig({
                        aiModel: aiModelName,
                        aiAdvisoryThreshold: aiThreshold,
                      });
                      await onRefreshHostConsole();
                      onBanner('Platform AI configuration saved.');
                    })
                  }
                  className="px-4 py-2.5 bg-[#818CF8] text-[#0F1117] font-bold rounded-xl cursor-pointer whitespace-nowrap"
                >
                  Save Platform Threshold Config
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
