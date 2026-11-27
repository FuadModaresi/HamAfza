import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { computeFundProgress, getEligibleCandidates } from '../src/shared/roscaRules.ts';
import type { FundDetail, Language, UserProfile } from '../src/shared/types.ts';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function buildFundContextSummary(fund: FundDetail | null, user: UserProfile): string {
  if (!fund) {
    return `کاربر فعلی: ${user.name} (${user.email}). در حال حاضر صندوقی انتخاب نشده است.`;
  }

  const progress = computeFundProgress(fund.contributionAmount, fund.members);
  const eligible = getEligibleCandidates(fund.members, fund.draws, fund.currentCycle);

  const memberLines = fund.members
    .map(
      (m) =>
        `- ${m.name} (${m.role === 'admin' ? 'مدیر' : 'عضو'}): وضعیت پرداخت دوره جاری = ${m.contributionStatus}، برنده شده در دور فعلی = ${
          m.hasWonCurrentCycle ? `بله (دوره ${m.wonInPeriod})` : 'خیر'
        }`
    )
    .join('\n');

  const drawLines =
    fund.draws.length === 0
      ? 'هنوز قرعه‌کشی ثبت نشده است.'
      : fund.draws
          .map(
            (d) =>
              `- دور ${d.cycleNumber}، دوره ${d.periodNumber}: برنده ${d.winnerName}، مبلغ کل ${d.potAmount.toLocaleString('en-US')} تومان، تاریخ ${d.drawnAt}، کد تأیید ${d.proofHash.slice(0, 12)}...`
          )
          .join('\n');

  return [
    `کاربر فعلی: ${user.name} (نقش در این صندوق: ${fund.myRole === 'admin' ? 'مدیر صندوق' : 'عضو'})`,
    `نام صندوق: ${fund.name}`,
    `توضیحات: ${fund.description || 'ندارد'}`,
    `مبلغ سهم هر دوره: ${fund.contributionAmount.toLocaleString('en-US')} تومان (${fund.period === 'monthly' ? 'ماهانه' : 'هفتگی'})`,
    `دور فعلی: ${fund.currentCycle} | دوره پرداخت فعلی: ${fund.currentPeriod}`,
    `تعداد اعضا: ${fund.memberCount} از ${fund.maxMembers}`,
    `پیشرفت واریز دوره جاری: ${progress.verifiedCount} تاییدشده توسط مدیر، ${progress.reportedCount} ثبت‌شده توسط عضو، ${progress.pendingCount} پرداخت‌نشده (${progress.collectedAmount.toLocaleString('en-US')} از ${progress.expectedPotAmount.toLocaleString('en-US')} تومان)`,
    `واجدین شرایط قرعه‌کشی بعدی (${eligible.length} نفر): ${eligible.map((e) => e.name).join('، ') || 'هیچ‌کس'}`,
    `فهرست اعضا:\n${memberLines}`,
    `تاریخچه قرعه‌کشی‌ها:\n${drawLines}`,
  ].join('\n');
}

export async function generateAssistantReplyStream(params: {
  message: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  fund: FundDetail | null;
  user: UserProfile;
  lang: Language;
  onChunk: (text: string) => void;
}): Promise<void> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error('GEMINI_API_KEY_MISSING');
  }

  const fundContext = buildFundContextSummary(params.fund, params.user);
  const systemInstruction = [
    'شما دستیار هوشمند پلتفرم هم‌افزا (Ham Afza) هستید؛ پلتفرم شفاف مدیریت صندوق‌های قرعه‌کشی خانگی و دوستانه (ROSCA).',
    'وظایف شما:',
    '1. توضیح دادن نحوه کارکرد صندوق قرعه‌کشی (ROSCA) به زبان ساده و گام‌به‌گام برای اعضای جدید.',
    '2. خلاصه کردن وضعیت صندوق فعلی، واریزهای تاییدشده یا باقی‌مانده، واجدین شرایط قرعه‌کشی و تاریخچه برندگان با استناد دقیق به داده‌های زیر.',
    '3. پاسخگویی شفاف به فارسی (مگر اینکه کاربر به انگلیسی سوال کند یا زبان رابط انگلیسی باشد و سوال انگلیسی باشد).',
    '4. هرگز عدد، تاریخ یا نام برنده جعلی نسازید؛ فقط به داده‌های واقعی ارائه‌شده استناد کنید.',
    '5. پاسخ‌ها را مختصر (حداکثر ۴ تا ۶ خط)، منظم، محترمانه و کاربردی نگه دارید.',
    '',
    'اطلاعات زنده صندوق انتخاب‌شده:',
    fundContext,
  ].join('\n');

  const conversationContents = [
    ...params.history.slice(-8).map((item) => ({
      role: item.role === 'assistant' ? ('model' as const) : ('user' as const),
      parts: [{ text: item.content }],
    })),
    {
      role: 'user' as const,
      parts: [{ text: params.message }],
    },
  ];

  const stream = await ai.models.generateContentStream({
    model: 'gemini-4-hydrogen',
    contents: conversationContents,
    config: {
      systemInstruction,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });

  let emitted = false;
  for await (const chunk of stream) {
    const piece = chunk.text;
    if (piece) {
      emitted = true;
      params.onChunk(piece);
    }
  }

  if (!emitted) {
    throw new Error('EMPTY_AI_RESPONSE');
  }
}
