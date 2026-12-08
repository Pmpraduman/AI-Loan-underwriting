import fs from 'fs';
import crypto from 'crypto';
import { Type, ThinkingLevel } from '@google/genai';
import type {
  LoanApplication,
  PolicyChunk,
  PolicyDocument,
  RetrievedPolicyContext,
} from '../../src/types/underwriting.ts';
import { storage } from '../storage.ts';
import { getGeminiClient, GEMINI_MODEL, formatGeminiError } from '../gemini.ts';

export interface PolicyRetriever {
  retrieve(query: string, loanProduct?: string, topK?: number): RetrievedPolicyContext[];
}

/**
 * Modular Keyword + BM25-inspired Policy Retriever.
 * Easily replaceable with ChromaDB or external vector store.
 */
export class InMemoryPolicyRetriever implements PolicyRetriever {
  retrieve(query: string, loanProduct?: string, topK = 5): RetrievedPolicyContext[] {
    const db = storage.readDb();
    const tokens = query
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length > 2);

    if (tokens.length === 0) return [];

    const scored: RetrievedPolicyContext[] = [];

    for (const policy of db.policies) {
      if (
        loanProduct &&
        policy.loanProduct !== 'All' &&
        policy.loanProduct !== loanProduct
      ) {
        continue;
      }
      for (const chunk of policy.chunks) {
        const haystack = `${policy.title} ${chunk.section} ${chunk.content}`.toLowerCase();
        let hits = 0;
        for (const token of tokens) {
          if (haystack.includes(token)) {
            hits += 1;
          }
        }
        if (hits > 0) {
          const relevanceScore = Math.min(0.99, Math.round((hits / Math.max(3, tokens.length * 0.4)) * 100) / 100);
          scored.push({
            chunkId: chunk.id,
            policyTitle: policy.title,
            version: policy.version,
            pageNumber: chunk.pageNumber,
            section: chunk.section,
            excerpt: chunk.content,
            relevanceScore,
          });
        }
      }
    }

    return scored.sort((a, b) => b.relevanceScore - a.relevanceScore).slice(0, topK);
  }
}

export const policyRetriever: PolicyRetriever = new InMemoryPolicyRetriever();

export async function extractPolicyChunksFromPdf(params: {
  filePath: string;
  mimeType: string;
  fileName: string;
  policyId: string;
  policyTitle: string;
  version: string;
}): Promise<PolicyChunk[]> {
  const ai = getGeminiClient();
  const base64Data = fs.readFileSync(params.filePath).toString('base64');

  const prompt = `Extract all policy clauses and sections from this lending policy document (${params.fileName}).
Split the content into logical section chunks with accurate pageNumber and section headings.
CRITICAL: Extract ONLY what is written in the document. Do not invent policy rules or page numbers.`;

  try {
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: params.mimeType,
              data: base64Data,
            },
          },
          { text: prompt },
        ],
      },
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            chunks: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  pageNumber: { type: Type.INTEGER },
                  section: { type: Type.STRING },
                  content: { type: Type.STRING },
                },
                required: ['pageNumber', 'section', 'content'],
              },
            },
          },
          required: ['chunks'],
        },
      },
    });

    const raw = (response.text ?? '').trim();
    if (!raw) throw new Error('Gemini returned empty response extracting policy document.');
    const parsed = JSON.parse(raw) as {
      chunks: Array<{ pageNumber: number; section: string; content: string }>;
    };

    return (parsed.chunks || []).map((c) => ({
      id: `CHK-${crypto.randomUUID().slice(0, 6)}`,
      policyId: params.policyId,
      policyTitle: params.policyTitle,
      version: params.version,
      pageNumber: Math.max(1, Number(c.pageNumber) || 1),
      section: c.section || 'General Clause',
      content: c.content,
    }));
  } catch (err) {
    throw new Error(formatGeminiError(err));
  }
}

export async function retrieveAndExplainPoliciesForApplication(
  app: LoanApplication
): Promise<{
  retrieved: RetrievedPolicyContext[];
  explanation: string;
}> {
  const queryParts = [
    app.loanDetails.loanProduct,
    app.borrower.employmentType,
    'age income foir tenure loan amount documents overdue',
    app.financialAnalysis && app.financialAnalysis.foirPercent && app.financialAnalysis.foirPercent > 50
      ? 'foir threshold exception'
      : '',
    app.creditBureauReport && app.creditBureauReport.overdueAccounts > 0
      ? 'overdue obligations credit'
      : '',
  ];
  const retrieved = policyRetriever.retrieve(
    queryParts.join(' '),
    app.loanDetails.loanProduct,
    6
  );

  if (retrieved.length === 0) {
    return {
      retrieved: [],
      explanation: 'No matching policy evidence found',
    };
  }

  const ai = getGeminiClient();
  const contextBlock = retrieved
    .map(
      (r, idx) =>
        `[${idx + 1}] Policy: "${r.policyTitle}" (${r.version}), Page ${r.pageNumber}, Section "${r.section}":\n${r.excerpt}`
    )
    .join('\n\n');

  const prompt = `You are a lending policy analyst. Based STRICTLY on the retrieved policy excerpts below, explain which rules apply to this loan application.
CRITICAL:
- Cite ONLY the policy title, version, page number, and section present in the retrieved excerpts.
- Do NOT invent policy clauses or external regulatory rules.
- Clearly note that sample Demo Finance Ltd. policies are illustrative.

Application Context:
- Product: ${app.loanDetails.loanProduct}
- Requested Amount: ₹${app.loanDetails.requestedAmount.toLocaleString('en-IN')}
- Tenure: ${app.loanDetails.tenureMonths} months
- Declared Net Income: ₹${app.borrower.monthlyNetIncome.toLocaleString('en-IN')}/mo
- Computed FOIR: ${app.financialAnalysis?.foirPercent !== null && app.financialAnalysis?.foirPercent !== undefined ? `${app.financialAnalysis.foirPercent}%` : 'Incomplete'}

Retrieved Policy Excerpts:
${contextBlock}`;

  try {
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summaryExplanation: { type: Type.STRING },
            clauseNotes: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  chunkId: { type: Type.STRING },
                  applicabilityNote: { type: Type.STRING },
                },
                required: ['chunkId', 'applicabilityNote'],
              },
            },
          },
          required: ['summaryExplanation', 'clauseNotes'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim()) as {
      summaryExplanation?: string;
      clauseNotes?: Array<{ chunkId: string; applicabilityNote: string }>;
    };

    const enriched = retrieved.map((r, i) => ({
      ...r,
      aiExplanation:
        parsed.clauseNotes?.[i]?.applicabilityNote ||
        parsed.clauseNotes?.find((c) => c.chunkId === r.chunkId)?.applicabilityNote,
    }));

    return {
      retrieved: enriched,
      explanation: parsed.summaryExplanation || 'Applicable policy clauses retrieved.',
    };
  } catch (err) {
    throw new Error(formatGeminiError(err));
  }
}

export function addManualPolicyDocument(params: {
  title: string;
  institutionName: string;
  version: string;
  effectiveDate: string;
  loanProduct: PolicyDocument['loanProduct'];
  sections: Array<{ pageNumber: number; section: string; content: string }>;
  fileName?: string;
}): PolicyDocument {
  const db = storage.readDb();
  const policyId = `POL-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
  const doc: PolicyDocument = {
    id: policyId,
    title: params.title,
    institutionName: params.institutionName,
    version: params.version,
    effectiveDate: params.effectiveDate,
    loanProduct: params.loanProduct,
    fileName: params.fileName,
    uploadedAt: new Date().toISOString(),
    isIllustrative: true,
    chunks: params.sections.map((s) => ({
      id: `CHK-${crypto.randomUUID().slice(0, 6)}`,
      policyId,
      policyTitle: params.title,
      version: params.version,
      pageNumber: s.pageNumber,
      section: s.section,
      content: s.content,
    })),
  };
  db.policies.push(doc);
  storage.writeDb(db);
  return doc;
}
