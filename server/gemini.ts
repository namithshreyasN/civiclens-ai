import { GoogleGenAI } from '@google/genai';
import {
  CATEGORIES,
  isValidCategory,
  isValidSeverity,
  SEVERITIES,
} from '../shared/types.ts';
import type { AIAnalysisResult } from '../shared/types.ts';

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    isCivicIssue: {
      type: 'boolean',
      description:
        'True if the photo clearly depicts a public civic/infrastructure problem such as a pothole, road damage, overflowing garbage, damaged streetlight, water leak, drainage blockage, or similar public maintenance issue. False for selfies, indoor rooms, food, pets, screenshots, or unrelated scenes.',
    },
    warning: {
      type: 'string',
      description:
        'If isCivicIssue is false, explain briefly and politely what was seen and warn the citizen. Empty string if isCivicIssue is true.',
    },
    category: {
      type: 'string',
      enum: [...CATEGORIES],
      description: 'Best matching civic issue category.',
    },
    severity: {
      type: 'string',
      enum: [...SEVERITIES],
      description: 'Estimated urgency: Low (cosmetic/minor), Medium (inconvenience/localized hazard), High (immediate safety risk or major disruption).',
    },
    title: {
      type: 'string',
      description: 'Concise factual title under 65 characters summarizing the civic issue.',
    },
    description: {
      type: 'string',
      description: 'Clear 1 to 2 sentence factual description suitable for municipal dispatch crews.',
    },
    confidenceNote: {
      type: 'string',
      description: 'Brief plain-language note explaining why this category and severity were chosen.',
    },
  },
  required: [
    'isCivicIssue',
    'warning',
    'category',
    'severity',
    'title',
    'description',
    'confidenceNote',
  ],
};

export async function analyzeIssuePhoto(dataUrl: string): Promise<AIAnalysisResult> {
  const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) {
    throw new Error('Invalid image format provided for analysis.');
  }
  const mimeType = match[1].replace('image/jpg', 'image/jpeg');
  const base64Data = match[2];

  const ai = getClient();

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction:
      'You are an objective municipal civic-infrastructure triage assistant. Inspect the photograph carefully. Decide whether it shows a real outdoor or public civic maintenance problem (Road Damage, Garbage, Streetlight, Water Leakage, Drainage, or Other). If it does not depict a civic issue, set isCivicIssue to false and explain clearly in warning. Otherwise write a concise factual title and a clear 1-2 sentence dispatch description. Never invent street names or personal information.',
    input: [
      {
        type: 'image',
        mime_type: mimeType,
        data: base64Data,
      },
      {
        type: 'text',
        text: 'Analyze this citizen-submitted photograph and return the structured civic issue assessment.',
      },
    ],
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: RESPONSE_SCHEMA,
    },
    generation_config: {
      thinking_level: 'low',
    },
    store: false,
  });

  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    throw new Error('AI analysis returned an empty response.');
  }

  let parsed: Partial<AIAnalysisResult>;
  try {
    parsed = JSON.parse(rawText) as Partial<AIAnalysisResult>;
  } catch {
    throw new Error('AI analysis returned an unreadable response.');
  }

  return {
    isCivicIssue: Boolean(parsed.isCivicIssue),
    warning: typeof parsed.warning === 'string' ? parsed.warning.trim().slice(0, 260) : '',
    category: isValidCategory(parsed.category) ? parsed.category : 'Other',
    severity: isValidSeverity(parsed.severity) ? parsed.severity : 'Medium',
    title:
      typeof parsed.title === 'string' && parsed.title.trim()
        ? parsed.title.trim().slice(0, 90)
        : 'Reported civic issue',
    description:
      typeof parsed.description === 'string' ? parsed.description.trim().slice(0, 500) : '',
    confidenceNote:
      typeof parsed.confidenceNote === 'string' ? parsed.confidenceNote.trim().slice(0, 220) : '',
  };
}
