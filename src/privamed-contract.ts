/**
 * PrivaMed AI — TypeScript SDK Bridge
 * Witness providers + Midnight contract API (SDK v4)
 *
 * Midnight Hackathon 2026 · AI Track
 */

import {
  deployContract,
  submitCallTx,
  findDeployedContract,
  type ContractProviders,
  type DeployedContract,
} from "@midnight-ntwrk/midnight-js-contracts";

import { type ContractAddress } from "@midnight-ntwrk/compact-runtime";

// ─── Types ───────────────────────────────────────────────────────────────────

export interface PrivateHealthInput {
  age: number;
  symptoms: SymptomEntry[];
  vitals: VitalSigns;
  hasChronic: boolean;
  isVaccinated: boolean;
}

export interface SymptomEntry {
  name: string;
  severity: number;
  duration_days: number;
}

export interface VitalSigns {
  temperature_c: number;
  heart_rate_bpm: number;
  blood_pressure_sys: number;
  spo2_percent: number;
}

export type RiskLevel = "LOW" | "MEDIUM" | "HIGH";

export interface AssessmentResult {
  riskLevel: RiskLevel;
  seekCareUrgently: boolean;
  aiRecommendation: string;
  privacyGuarantee: string;
  zkProofGenerated: boolean;
}

export interface PublicStats {
  totalAssessments: bigint;
  highRisk: bigint;
  mediumRisk: bigint;
  lowRisk: bigint;
}

// ─── Private Computation (Local Only) ────────────────────────────────────────

function computeAgeGroup(age: number): number {
  if (age < 18) return 0;
  if (age < 65) return 1;
  return 2;
}

function computeSymptomScore(symptoms: SymptomEntry[]): number {
  if (!symptoms.length) return 0;
  const WEIGHTS: Record<string, number> = {
    "chest pain": 2.5, "difficulty breathing": 2.3, "high fever": 1.8,
    "severe headache": 1.6, "vomiting": 1.4, "dizziness": 1.3,
    "cough": 1.0, "fatigue": 0.9, "sore throat": 0.8, "runny nose": 0.6,
  };
  let totalScore = 0, maxScore = 0;
  for (const s of symptoms) {
    const w = WEIGHTS[s.name.toLowerCase()] ?? 1.0;
    const df = Math.min(1 + s.duration_days * 0.1, 2.0);
    totalScore += s.severity * w * df;
    maxScore += 10 * w * 2.0;
  }
  return Math.min(Math.round((totalScore / maxScore) * 100), 100);
}

function computeVitalRiskScore(v: VitalSigns): number {
  let risk = 0, factors = 0;
  risk += Math.min(Math.abs(v.temperature_c - 36.6) * 25, 100); factors++;
  if (v.heart_rate_bpm < 60 || v.heart_rate_bpm > 100) {
    const d = v.heart_rate_bpm < 60 ? 60 - v.heart_rate_bpm : v.heart_rate_bpm - 100;
    risk += Math.min(d * 2, 100);
  }
  factors++;
  if (v.blood_pressure_sys > 130) risk += Math.min((v.blood_pressure_sys - 130) * 2, 100);
  else if (v.blood_pressure_sys < 90) risk += Math.min((90 - v.blood_pressure_sys) * 3, 100);
  factors++;
  if (v.spo2_percent < 95) risk += Math.min((95 - v.spo2_percent) * 15, 100);
  factors++;
  return Math.min(Math.round(risk / factors), 100);
}

// ─── Witness Provider ─────────────────────────────────────────────────────────

export function createWitnessProvider(input: PrivateHealthInput) {
  const ageGroup     = computeAgeGroup(input.age);
  const symptomScore = computeSymptomScore(input.symptoms);
  const vitalScore   = computeVitalRiskScore(input.vitals);
  return {
    age_group:          (): number  => ageGroup,
    symptom_score:      (): number  => symptomScore,
    vital_risk_score:   (): number  => vitalScore,
    chronic_flag:       (): boolean => input.hasChronic,
    vaccination_status: (): boolean => input.isVaccinated,
  };
}

// ─── AI Recommendation ───────────────────────────────────────────────────────

const FALLBACKS: Record<RiskLevel, string> = {
  HIGH:   "⚠️ Your assessment indicates HIGH risk. Please seek emergency medical care immediately.",
  MEDIUM: "📋 MODERATE concern detected. Schedule a doctor visit within 24 hours.",
  LOW:    "✅ LOW risk detected. Rest, stay hydrated, and use over-the-counter remedies as needed.",
};

export async function generateAIRecommendation(
  riskLevel: RiskLevel,
  symptomCount: number,
  apiKey: string
): Promise<string> {
  const prompt =
    `You are a medical triage assistant integrated into a privacy-preserving health app. ` +
    `A zero-knowledge proof system has classified this patient's risk level as: ${riskLevel}. ` +
    `They reported ${symptomCount} symptom(s). Give a single empathetic, actionable 2-sentence recommendation.`;
  try {
    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: "llama-3.3-70b-versatile", max_tokens: 150,
        messages: [{ role: "user", content: prompt }],
      }),
    });
    if (!response.ok) return FALLBACKS[riskLevel];
    const data = await response.json();
    const text = data.choices?.[0]?.message?.content;
    return (text && text.length > 20) ? text : FALLBACKS[riskLevel];
  } catch {
    return FALLBACKS[riskLevel];
  }
}

// ─── Midnight Contract Class ──────────────────────────────────────────────────

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyContract = any;

export class PrivaMedContract {
  private deployed: DeployedContract<AnyContract> | null = null;

  constructor(
    private providers: ContractProviders<AnyContract>,
    private compiledContract: AnyContract
  ) {}

  get contractAddress(): ContractAddress | null {
    return this.deployed?.deployTxData.public.contractAddress ?? null;
  }

  async deploy(): Promise<ContractAddress> {
    console.log("🚀 Deploying PrivaMed contract to Midnight...");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    this.deployed = await (deployContract as any)(this.providers, {
      compiledContract: this.compiledContract,
    });
    const addr = this.deployed!.deployTxData.public.contractAddress;
    console.log(`✅ Contract deployed at: ${addr}`);
    return addr;
  }

  async connectToExisting(contractAddress: ContractAddress): Promise<void> {
    console.log(`🔗 Connecting to existing contract at: ${contractAddress}`);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    this.deployed = await (findDeployedContract as any)(this.providers, {
      compiledContract: this.compiledContract,
      contractAddress,
    });
    console.log("✅ Connected to existing contract");
  }

  async runAssessment(
    healthInput: PrivateHealthInput,
    currentSlot: number,
    apiKey: string
  ): Promise<AssessmentResult> {
    if (!this.deployed) throw new Error("Contract not deployed or connected");
    console.log("🔐 Generating ZK proof locally (data never leaves device)...");

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const txResult = await (submitCallTx as any)(this.providers, {
      compiledContract: this.compiledContract,
      circuitId:        "assess_risk",
      contractAddress:  this.deployed.deployTxData.public.contractAddress,
      args:             [currentSlot],
    });

    const result    = txResult.private.result as { risk_level: number; seek_care_urgently: boolean };
    const riskLevel = (["LOW", "MEDIUM", "HIGH"] as RiskLevel[])[result.risk_level];
    const recommendation = await generateAIRecommendation(riskLevel, healthInput.symptoms.length, apiKey);

    return {
      riskLevel,
      seekCareUrgently: result.seek_care_urgently,
      aiRecommendation: recommendation,
      privacyGuarantee:
        "Your symptoms, vitals, and personal data were processed exclusively on your device. " +
        "Only a cryptographic ZK proof of your risk classification was submitted to the blockchain. " +
        "No identifying information is stored anywhere — guaranteed by mathematics, not policy.",
      zkProofGenerated: true,
    };
  }

  async getPublicStats(): Promise<PublicStats> {
    if (!this.deployed) throw new Error("Contract not deployed or connected");

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const txResult = await (submitCallTx as any)(this.providers, {
      compiledContract: this.compiledContract,
      circuitId:        "get_public_stats",
      contractAddress:  this.deployed.deployTxData.public.contractAddress,
      args:             [],
    });

    const [total, high, medium, low] = txResult.private.result as [bigint, bigint, bigint, bigint];
    return {
      totalAssessments: total,
      highRisk:         high,
      mediumRisk:       medium,
      lowRisk:          low,
    };
  }
}

export default PrivaMedContract;