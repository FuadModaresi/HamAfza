import type { AppRole, Language } from './types';

export interface PortfolioHighlight {
  id: string;
  eyebrow: string;
  title: string;
  description: string;
  metricValue: string;
  metricLabel: string;
}

export interface PortfolioStep {
  id: string;
  numberLabel: string;
  title: string;
  summary: string;
  bullets: string[];
  screenPreviewTitle: string;
  screenPreviewLines: Array<{ label: string; value: string }>;
  tip: string;
}

export interface PortfolioFaqItem {
  id: string;
  question: string;
  answer: string;
}

export interface SampleCycleState {
  round: number;
  totalMembers: number;
  contributionPerMember: number;
  totalPot: number;
  eligibleCount: number;
  winnersSoFar: string[];
  currentWinner: string;
  members: Array<{
    name: string;
    paid: boolean;
    wonInRound: number | null;
  }>;
}

const SAMPLE_MEMBER_NAMES_FA = ['سارا احمدی', 'امیرحسین رضایی', 'مریم کریمی', 'علی حسینی'] as const;
const SAMPLE_MEMBER_NAMES_EN = ['Sara Ahmadi', 'Amir Rezaei', 'Maryam Karimi', 'Ali Hosseini'] as const;

export function simulateSampleCycle(roundInput: number, lang: Language): SampleCycleState {
  const names = lang === 'fa' ? SAMPLE_MEMBER_NAMES_FA : SAMPLE_MEMBER_NAMES_EN;
  const totalMembers = names.length;
  const clampedRound = Math.max(1, Math.min(totalMembers, Math.floor(roundInput) || 1));
  const contributionPerMember = 2_000_000;
  const totalPot = totalMembers * contributionPerMember;

  // Deterministic fair rotation: one new winner per round without repeats within the cycle
  const winOrder = [2, 0, 3, 1];
  const winnersSoFar = winOrder.slice(0, clampedRound).map((idx) => names[idx]);
  const currentWinner = names[winOrder[clampedRound - 1]];

  const members = names.map((name, idx) => {
    const winRoundIdx = winOrder.indexOf(idx);
    const wonInRound = winRoundIdx !== -1 && winRoundIdx < clampedRound ? winRoundIdx + 1 : null;
    return {
      name,
      paid: true,
      wonInRound,
    };
  });

  return {
    round: clampedRound,
    totalMembers,
    contributionPerMember,
    totalPot,
    eligibleCount: totalMembers - clampedRound,
    winnersSoFar,
    currentWinner,
    members,
  };
}

export interface PortfolioCopy {
  navLabel: string;
  badgeText: string;
  heroTitle: string;
  heroLead: string;
  heroPrimaryCta: string;
  heroSecondaryCta: string;
  showcaseTitle: string;
  showcaseSubtitle: string;
  simulatorTitle: string;
  simulatorDesc: string;
  simulatorRoundLabel: string;
  simulatorPotLabel: string;
  simulatorEligibleLabel: string;
  simulatorWinnerLabel: string;
  simulatorPaidTag: string;
  simulatorWonTag: string;
  highlights: PortfolioHighlight[];
  guideTitle: string;
  guideSubtitle: string;
  roleTabs: {
    admin: string;
    member: string;
  };
  stepsByRole: Record<AppRole, PortfolioStep[]>;
  faqTitle: string;
  faqSubtitle: string;
  faqs: PortfolioFaqItem[];
  footerCtaTitle: string;
  footerCtaSubtitle: string;
  footerCtaAuth: string;
  footerCtaAdmin: string;
  footerCtaMember: string;
}

const PORTFOLIO_COPY: Record<Language, PortfolioCopy> = {
  fa: {
    navLabel: 'معرفی و راهنما',
    badgeText: 'پلتفرم مدیریت صندوق‌های قرعه‌کشی خانوادگی و دوستانه',
    heroTitle: 'چطور یک صندوق قرض‌الحسنه شفاف، منصفانه و بی‌دردسر بسازیم؟',
    heroLead:
      'هم‌افزا تمام چرخه صندوق‌های قرعه‌کشی (ROSCA) را از صدور دعوت‌نامه یک‌بارمصرف تا پیگیری واریزها و قرعه‌کشی رمزنگاری‌شده در یک فضای مشترک و به‌روزرسانی لحظه‌ای جمع می‌کند.',
    heroPrimaryCta: 'مشاهده مراحل کار',
    heroSecondaryCta: 'شروع با حساب کاربری',
    showcaseTitle: 'معماری محصول و قابلیت‌های کلیدی هم‌افزا',
    showcaseSubtitle:
      'هر بخش طوری طراحی شده که اعتماد بین اعضای خانواده، همکاران یا دوستان با مستندات عددی و قابل راستی‌آزمایی حفظ شود.',
    simulatorTitle: 'پیش‌نمایش زنده یک چرخه ۴ نفره',
    simulatorDesc: 'با انتخاب هر دوره ببینید چطور برندگان قبلی از قرعه‌کشی دوره بعد کنار می‌روند تا همه یک‌بار برنده شوند.',
    simulatorRoundLabel: 'دوره',
    simulatorPotLabel: 'مبلغ کل صندوق',
    simulatorEligibleLabel: 'باقی‌مانده برای قرعه‌کشی',
    simulatorWinnerLabel: 'برنده این دوره',
    simulatorPaidTag: 'واریز تأییدشده',
    simulatorWonTag: 'برنده دور',
    highlights: [
      {
        id: 'sha256-lottery',
        eyebrow: 'اصالت رمزنگاری‌شده',
        title: 'قرعه‌کشی عادلانه با اثر انگشت SHA-256',
        description:
          'پیش از هر قرعه‌کشی، فهرست واجدین شرایط با بذر تصادفی امن ترکیب شده و هش یکتای آن در سابقه صندوق ثبت می‌شود تا هر عضو بتواند صحت قرعه‌کشی را مستقل بررسی کند.',
        metricValue: 'SHA-256',
        metricLabel: 'راستی‌آزمایی مستقل',
      },
      {
        id: 'realtime-sync',
        eyebrow: 'به‌روزرسانی آنی',
        title: 'همگام‌سازی لحظه‌ای بین مدیر و تمام اعضا',
        description:
          'وقتی عضوی واریز را ثبت می‌کند یا مدیر دریافتی‌ها و نتیجه قرعه‌کشی را نهایی می‌کند، صفحه سایر کاربران بدون نیاز به رفرش کردن به‌صورت خودکار به‌روزرسانی می‌شود.',
        metricValue: 'آنی',
        metricLabel: 'همگام‌سازی زنده',
      },
      {
        id: 'role-isolation',
        eyebrow: 'تفکیک کامل دسترسی',
        title: 'جداسازی دقیق فضای مدیر صندوق و عضو صندوق',
        description:
          'هر مدیر فقط صندوق‌های ساخته‌شده توسط خودش را می‌بیند و کنترل می‌کند، و اعضا تنها با کد یا لینک دعوت یکتا می‌توانند به صندوق مشخصی بپیوندند.',
        metricValue: '۲ نقش',
        metricLabel: 'دسترسی ایزوله‌شده',
      },
      {
        id: 'member-lifecycle',
        eyebrow: 'مدیریت منعطف اعضا',
        title: 'دعوت یک‌بارمصرف، افزودن مستقیم و جایگزینی عضو',
        description:
          'اگر عضوی پیش از پایان دور انصراف دهد، مدیر می‌تواند با یک کلیک عضو جایگزین ثبت کند و حتی وضعیت پرداخت دوره جاری را به نفر جدید منتقل نماید.',
        metricValue: '۶ تم',
        metricLabel: 'شخصی‌سازی ظاهری',
      },
    ],
    guideTitle: 'راهنمای گام‌به‌گام کار با هم‌افزا',
    guideSubtitle: 'نقش مورد نظر خود را انتخاب کنید تا دقیقاً ببینید در هر مرحله چه کاری باید انجام دهید.',
    roleTabs: {
      admin: 'مسیر مدیر صندوق',
      member: 'مسیر عضو صندوق',
    },
    stepsByRole: {
      admin: [
        {
          id: 'admin-step-1',
          numberLabel: '۰۱',
          title: 'ایجاد حساب و ساخت اولین صندوق',
          summary:
            'پس از ورود به حساب کاربری، نقش «مدیر صندوق» را انتخاب کنید و با زدن دکمه «ایجاد صندوق»، مشخصات صندوق را تعریف نمایید.',
          bullets: [
            'نام صندوق، توضیحات کوتاه و مبلغ سهم هر عضو در هر دوره (به تومان) را مشخص کنید.',
            'بازه زمانی صندوق (ماهانه یا هفتگی)، تاریخ شروع و حداکثر تعداد اعضا را تعیین نمایید.',
            'به‌عنوان مدیر صندوق، فقط شما و اعضای دعوت‌شده به این صندوق دسترسی خواهید داشت.',
          ],
          screenPreviewTitle: 'مشخصات پایه صندوق جدید',
          screenPreviewLines: [
            { label: 'مبلغ سهم هر دوره', value: '۲,۰۰۰,۰۰۰ تومان' },
            { label: 'دوره پرداخت', value: 'ماهانه · ۱۲ عضو' },
            { label: 'سقف کل صندوق', value: '۲۴,۰۰۰,۰۰۰ تومان' },
          ],
          tip: 'می‌توانید هم‌زمان چند صندوق مستقل با مبالغ و دوره‌های متفاوت مدیریت کنید.',
        },
        {
          id: 'admin-step-2',
          numberLabel: '۰۲',
          title: 'دعوت اعضا با کد اختصاصی یا افزودن مستقیم',
          summary:
            'در تب «اعضا و واریزها»، برای هر عضو یک کد یا لینک دعوت یک‌بارمصرف بسازید یا ایمیل افراد ثبت‌نام‌شده را مستقیماً اضافه کنید.',
          bullets: [
            'با وارد کردن ایمیل دعوت‌شونده، کد دعوت فقط برای همان فرد قابل استفاده می‌شود.',
            'لینک دعوت یکتا را در واتساپ یا تلگرام برای عضو بفرستید تا با یک کلیک عضو شود.',
            'در صورت نیاز می‌توانید دعوت‌نامه‌های استفاده‌نشده را لغو یا عضو فعلی را جایگزین کنید.',
          ],
          screenPreviewTitle: 'دعوت‌نامه اختصاصی و یک‌بارمصرف',
          screenPreviewLines: [
            { label: 'کد دعوت یکتا', value: 'HMZ-8492-A7' },
            { label: 'وضعیت', value: 'اختصاصی برای عضو جدید' },
            { label: 'ظرفیت باقی‌مانده', value: '۳ جایگاه خالی' },
          ],
          tip: 'هر عضو پس از پیوستن یک شناسه عضویت اختصاصی در جدول صندوق دریافت می‌کند.',
        },
        {
          id: 'admin-step-3',
          numberLabel: '۰۳',
          title: 'پیگیری واریزها و تأیید دریافت',
          summary:
            'اعضا پس از انتقال کارت‌به‌کارت یا بانکی، گزینه «تأیید واریز من» را می‌زنند و شما با «تأیید دریافت» وضعیت آن‌ها را قطعی می‌کنید.',
          bullets: [
            'وضعیت هر عضو با برچسب واضح (پرداخت‌نشده، ثبت‌شده توسط عضو، تأییدشده توسط مدیر) نمایش داده می‌شود.',
            'در زمان تسویه دسته‌جمعی، دکمه «تأیید دریافت همه» تمام پرداخت‌های ثبت‌شده را یکجا تأیید می‌کند.',
            'با فیلترهای جدول می‌توانید فوراً افراد در انتظار پرداخت را مشاهده کنید.',
          ],
          screenPreviewTitle: 'پنل کنترل واریزی‌های دوره',
          screenPreviewLines: [
            { label: 'تأییدشده توسط مدیر', value: '۱۰ عضو' },
            { label: 'ثبت‌شده در انتظار تأیید', value: '۲ عضو' },
            { label: 'پیشرفت صندوق دوره', value: '۸۳٪ تکمیل‌شده' },
          ],
          tip: 'بلافاصله پس از تأیید شما، نوار پیشرفت در صفحه همه اعضا به‌صورت زنده به‌روز می‌شود.',
        },
        {
          id: 'admin-step-4',
          numberLabel: '۰۴',
          title: 'برگزاری قرعه‌کشی شفاف و چرخ شانس',
          summary:
            'وقتی واریزهای دوره آماده شد، در تب «قرعه‌کشی شفاف» دکمه «برگزاری قرعه‌کشی» را بزنید تا برنده دوره با تعهد رمزنگاری‌شده انتخاب شود.',
          bullets: [
            'برندگان دوره‌های قبلی در همین چرخه به‌طور خودکار از فهرست نامزدها کنار گذاشته می‌شوند.',
            'پس از برنده شدن آخرین عضو، چرخه فعلی به پایان می‌رسد و دور جدید به‌طور خودکار آغاز می‌شود.',
            'در صورت نیاز به حذف صندوق متوقف‌شده، نام دقیق صندوق برای جلوگیری از حذف تصادفی بررسی می‌شود.',
          ],
          screenPreviewTitle: 'ثبت تعهد و نتیجه قرعه‌کشی',
          screenPreviewLines: [
            { label: 'اثر انگشت تعهد', value: '9f8e...42a1 (SHA-256)' },
            { label: 'واجدین شرایط دور', value: '۶ عضو باقی‌مانده' },
            { label: 'انتشار نتیجه', value: 'اعلام آنی برای تمام اعضا' },
          ],
          tip: 'از بخش «چرخ شانس» هم می‌توانید روزانه برای قرعه‌کشی‌های نمادین و سرگرمی بین اعضا استفاده کنید.',
        },
      ],
      member: [
        {
          id: 'member-step-1',
          numberLabel: '۰۱',
          title: 'ثبت‌نام و ورود در نقش عضو صندوق',
          summary:
            'حساب کاربری خود را بسازید و پس از ورود، گزینه «عضو صندوق» را انتخاب کنید تا وارد محیط شخصی اعضای صندوق شوید.',
          bullets: [
            'اگر لینک دعوت مدیر را باز کرده‌اید، کد دعوت به‌صورت خودکار ذخیره و آماده ثبت می‌ماند.',
            'از منوی حساب کاربری می‌توانید تصویر پروفایل، معرفی کوتاه و یکی از ۶ پالت رنگی (از جمله ابسیدین نیمه‌شب) را انتخاب کنید.',
            'هر زمان نیاز داشتید می‌توانید با یک کلیک بین نقش «عضو» و «مدیر» جابه‌جا شوید.',
          ],
          screenPreviewTitle: 'پروفایل و انتخاب نقش عضو',
          screenPreviewLines: [
            { label: 'نقش نشست فعال', value: 'عضو صندوق' },
            { label: 'پالت فعال', value: 'ابسیدین نیمه‌شب' },
            { label: 'وضعیت دعوت‌نامه', value: 'آماده پیوستن' },
          ],
          tip: 'ایمیل حساب شما در زمان عضویت اختصاصی با ایمیل ثبت‌شده در دعوت‌نامه تطبیق داده می‌شود.',
        },
        {
          id: 'member-step-2',
          numberLabel: '۰۲',
          title: 'پیوستن به صندوق با کد یا لینک یکتا',
          summary:
            'دکمه «عضویت با کد دعوت» را بزنید و کد اختصاصی دریافتی از مدیر صندوق را وارد کنید تا فهرست صندوق برای شما باز شود.',
          bullets: [
            'کدهای دعوت یک‌بارمصرف هستند و پس از پذیرش، به حساب شما متصل می‌شوند.',
            'بلافاصله می‌توانید مبلغ سهم دوره، تاریخ شروع، جدول اعضا و خط زمان کل چرخه را ببینید.',
            'اگر در چند صندوق مختلف عضو باشید، از فهرست کناری بین آن‌ها جابه‌جا شوید.',
          ],
          screenPreviewTitle: 'ورود به صندوق با کد اختصاصی',
          screenPreviewLines: [
            { label: 'فرمت کد دعوت', value: 'HMZ-XXXX-XX' },
            { label: 'اعتبارسنجی', value: 'تک‌کاربره و ایمن' },
            { label: 'دسترسی بعدی', value: 'مشاهده دفتر کل صندوق' },
          ],
          tip: 'اگر لینک دعوت مستقیم برایتان ارسال شده، نیازی به تایپ دستی کد نیست.',
        },
        {
          id: 'member-step-3',
          numberLabel: '۰۳',
          title: 'ثبت پرداخت سهم دوره و پیگیری تأییدیه',
          summary:
            'پس از واریز مبلغ سهم دوره به حساب مدیر صندوق، در بخش «نمای کلی» یا «اعضا و واریزها» روی «تأیید واریز من» کلیک کنید.',
          bullets: [
            'وضعیت شما بلافاصله به «ثبت‌شده توسط عضو» تغییر می‌کند و به مدیر اطلاع داده می‌شود.',
            'به محض اینکه مدیر دریافت را تأیید کند، وضعیت شما بدون نیاز به رفرش صفحه به «تأییدشده» تغییر می‌یابد.',
            'در هر لحظه می‌دانید چند نفر از اعضای صندوق سهم دوره جاری را تسویه کرده‌اند.',
          ],
          screenPreviewTitle: 'وضعیت پرداخت عضو در دوره',
          screenPreviewLines: [
            { label: 'سهم دوره جاری', value: '۲,۰۰۰,۰۰۰ تومان' },
            { label: 'مرحله فعلی', value: 'ثبت‌شده · در انتظار تأیید مدیر' },
            { label: 'مجموع جمع‌آوری‌شده', value: '۱۸,۰۰۰,۰۰۰ از ۲۴,۰۰۰,۰۰۰' },
          ],
          tip: 'برای شفافیت بیشتر، تاریخچه وضعیت واریز تمام اعضا در هر دوره برای همه اعضا قابل مشاهده است.',
        },
        {
          id: 'member-step-4',
          numberLabel: '۰۴',
          title: 'مشاهده برندگان و راستی‌آزمایی قرعه‌کشی',
          summary:
            'هنگامی که مدیر قرعه‌کشی را برگزار کند، اعلان برنده به‌صورت آنی روی صفحه شما ظاهر می‌شود و کل تاریخچه برندگان در دسترس است.',
          bullets: [
            'در تب «قرعه‌کشی شفاف» می‌توانید فهرست تمام برندگان دوره‌های قبل و افراد باقی‌مانده در چرخه را ببینید.',
            'هر قرعه‌کشی دارای هش تعهد SHA-256 و بذر قابل بررسی است تا هیچ دخل و تصرفی ممکن نباشد.',
            'وقتی نوبت شما برسد و برنده شوید، نشان برنده در کنار نام شما تا پایان دور ثبت می‌ماند.',
          ],
          screenPreviewTitle: 'گزارش اصالت قرعه‌کشی دوره',
          screenPreviewLines: [
            { label: 'وضعیت شما در دور', value: 'واجد شرایط قرعه‌کشی بعدی' },
            { label: 'بررسی اصالت', value: 'تطبیق کامل هش SHA-256' },
            { label: 'چرخ شانس روزانه', value: '۱ چرخش رایگان در روز' },
          ],
          tip: 'می‌توانید در تب «قرعه‌کشی شفاف» با یک کلیک صحت ریاضی تعهد SHA-256 هر دوره را بررسی کنید.',
        },
      ],
    },
    faqTitle: 'پرسش‌های متداول درباره کارکرد هم‌افزا',
    faqSubtitle: 'پاسخ روشن به رایج‌ترین سؤال‌های مدیران و اعضای صندوق‌ها',
    faqs: [
      {
        id: 'faq-fairness',
        question: 'آیا ممکن است یک نفر در یک دور دو بار برنده قرعه‌کشی شود؟',
        answer:
          'خیر. در هر دور از صندوق، افرادی که یک‌بار برنده شده‌اند به‌طور خودکار از فهرست واجدین شرایط دوره‌های بعدی همان دور کنار گذاشته می‌شوند تا زمانی که تمام اعضا برنده شوند و دور جدید آغاز گردد.',
      },
      {
        id: 'faq-proof',
        question: 'قرعه‌کشی رمزنگاری‌شده SHA-256 چطور شفافیت را تضمین می‌کند؟',
        answer:
          'پیش از انتخاب نهایی برنده، فهرست مرتب‌شده شناسه‌های واجد شرایط به همراه یک بذر تصادفی امن رمزنگاری شده و چکیده SHA-256 آن در سابقه قرعه‌کشی ذخیره می‌شود. هر عضو می‌تواند در صفحه قرعه‌کشی این تطابق را به‌صورت مستقیم راستی‌آزمایی کند.',
      },
      {
        id: 'faq-replace',
        question: 'اگر یکی از اعضا وسط دور بخواهد از صندوق خارج شود چه اتفاقی می‌افتد؟',
        answer:
          'مدیر صندوق می‌تواند در بخش «اعضا و واریزها» گزینه «جایگزینی» را انتخاب کند، ایمیل عضو جدید را ثبت نماید و در صورت توافق، وضعیت پرداخت دوره جاری عضو قبلی را به عضو جایگزین منتقل کند تا نظم دور به هم نخورد.',
      },
      {
        id: 'faq-spin',
        question: 'تفاوت «قرعه‌کشی شفاف» و «چرخ شانس» چیست؟',
        answer:
          '«قرعه‌کشی شفاف» قرعه‌کشی رسمی و دائمی صندوق برای تعیین دریافت‌کننده مبلغ کل دوره است که توسط مدیر و با ثبت در دفتر کل انجام می‌شود. «چرخ شانس» یک ابزار تفریحی روزانه برای اعضا با یک چرخش رایگان در روز است و تأثیری روی نوبت رسمی صندوق ندارد.',
      },
    ],
    footerCtaTitle: 'آماده شروع صندوق شفاف خود هستید؟',
    footerCtaSubtitle: 'در کمتر از یک دقیقه صندوق بسازید یا با کد دعوت مدیر وارد صندوق شوید.',
    footerCtaAuth: 'ورود یا ثبت‌نام در هم‌افزا',
    footerCtaAdmin: 'ساخت صندوق جدید',
    footerCtaMember: 'عضویت با کد دعوت',
  },
  en: {
    navLabel: 'Guide & Showcase',
    badgeText: 'Transparent Rotating Savings & Credit Platform',
    heroTitle: 'How Ham Afza makes group savings transparent from invite to payout',
    heroLead:
      'Ham Afza brings the entire ROSCA workflow together—from single-use member invitations and payment tracking to SHA-256 verifiable draws with live updates across every participant.',
    heroPrimaryCta: 'Explore Step-by-Step Guide',
    heroSecondaryCta: 'Sign In / Get Started',
    showcaseTitle: 'Product Architecture & Core Capabilities',
    showcaseSubtitle:
      'Built so family, colleague, and community savings groups operate with verifiable records instead of scattered spreadsheets.',
    simulatorTitle: 'Interactive 4-Member Cycle Preview',
    simulatorDesc: 'Switch rounds to watch how past winners exit the eligible pool until everyone receives one payout.',
    simulatorRoundLabel: 'Round',
    simulatorPotLabel: 'Total Cycle Pot',
    simulatorEligibleLabel: 'Remaining Eligible',
    simulatorWinnerLabel: 'Round Winner',
    simulatorPaidTag: 'Verified Paid',
    simulatorWonTag: 'Won R',
    highlights: [
      {
        id: 'sha256-lottery',
        eyebrow: 'Verifiable Fairness',
        title: 'Cryptographic SHA-256 Draw Commitment',
        description:
          'Before picking each period winner, eligible member IDs and a secure random seed are hashed with SHA-256 and recorded permanently so every member can verify the draw independently.',
        metricValue: 'SHA-256',
        metricLabel: 'Independent Proof',
      },
      {
        id: 'realtime-sync',
        eyebrow: 'Instant Broadcast',
        title: 'Live Multi-User Sync Without Refreshing',
        description:
          'Payment confirmations, admin verifications, member updates, and lottery results push automatically to connected participants as soon as they happen.',
        metricValue: 'Live',
        metricLabel: 'Zero-Refresh Sync',
      },
      {
        id: 'role-isolation',
        eyebrow: 'Strict Role Scope',
        title: 'Clean Separation Between Fund Admins & Members',
        description:
          'Admins only manage funds they created, while members join strictly via unique single-use invite codes or direct invite links issued by a fund admin.',
        metricValue: '2 Roles',
        metricLabel: 'Isolated Access',
      },
      {
        id: 'member-lifecycle',
        eyebrow: 'Flexible Roster',
        title: 'One-Time Invites, Direct Add & Member Replacement',
        description:
          'Need to swap out a departing member mid-cycle? Admins can replace them cleanly and optionally carry forward the current period payment status.',
        metricValue: '6 Themes',
        metricLabel: 'Custom Appearance',
      },
    ],
    guideTitle: 'How to Work with Ham Afza',
    guideSubtitle: 'Select your role below to inspect every stage from setup to payout.',
    roleTabs: {
      admin: 'Fund Admin Flow',
      member: 'Fund Member Flow',
    },
    stepsByRole: {
      admin: [
        {
          id: 'admin-step-1',
          numberLabel: '01',
          title: 'Create your account & launch a fund',
          summary:
            'After signing in, choose the Fund Admin role and click Create Fund to define contribution amount, cadence, start date, and member capacity.',
          bullets: [
            'Set the per-member contribution amount in Toman and choose monthly or weekly periods.',
            'Specify start date and maximum seats; total pot size updates automatically.',
            'Strict admin isolation keeps your created funds visible only to you and invited members.',
          ],
          screenPreviewTitle: 'Fund Configuration Summary',
          screenPreviewLines: [
            { label: 'Contribution per seat', value: '2,000,000 Toman' },
            { label: 'Cadence & Seats', value: 'Monthly · 12 Members' },
            { label: 'Total Period Pot', value: '24,000,000 Toman' },
          ],
          tip: 'You can manage multiple independent funds simultaneously from the left sidebar.',
        },
        {
          id: 'admin-step-2',
          numberLabel: '02',
          title: 'Invite members via unique codes or direct add',
          summary:
            'Open Members & Payments to generate single-use invite codes/links or add already-registered users directly.',
          bullets: [
            'Bind an invitation to a specific email address or issue a single-use shareable link.',
            'Copy the direct invite link so recipients only need one click after registering.',
            'Revoke unused invitations or replace departing members at any point.',
          ],
          screenPreviewTitle: 'Single-Use Invitation Control',
          screenPreviewLines: [
            { label: 'Invite Code', value: 'HMZ-8492-A7' },
            { label: 'Scope', value: 'Single-use seat token' },
            { label: 'Open Slots', value: '3 remaining' },
          ],
          tip: 'Each joined member receives an individualized membership code inside the fund roster.',
        },
        {
          id: 'admin-step-3',
          numberLabel: '03',
          title: 'Track contributions & verify receipts',
          summary:
            'Once members confirm their bank transfer, verify them individually or approve all pending confirmations in one click.',
          bullets: [
            'Every seat displays clear status labels: Unpaid, Reported by Member, or Verified by Admin.',
            'Filter the table instantly to spot pending payers before draw day.',
            'Use Verify All Settled when reconciling multiple transfers together.',
          ],
          screenPreviewTitle: 'Period Contribution Ledger',
          screenPreviewLines: [
            { label: 'Verified by Admin', value: '10 members' },
            { label: 'Awaiting Verification', value: '2 members' },
            { label: 'Pot Collection Progress', value: '83% collected' },
          ],
          tip: 'Verifications immediately sync to all connected member screens.',
        },
        {
          id: 'admin-step-4',
          numberLabel: '04',
          title: 'Run the verifiable lottery & close the cycle',
          summary:
            'Head to Fair Lottery and trigger the draw. Past cycle winners are excluded automatically until every seat has won once.',
          bullets: [
            'Each draw publishes the winner, commitment hash, and random seed for transparency.',
            'When the final eligible member wins, the current cycle finishes and the next begins.',
            'If you ever need to permanently remove a fund you created, exact-name confirmation protects against accidents.',
          ],
          screenPreviewTitle: 'Cryptographic Draw Ledger',
          screenPreviewLines: [
            { label: 'Commitment Hash', value: '9f8e...42a1 (SHA-256)' },
            { label: 'Eligible Candidates', value: '6 seats left' },
            { label: 'Live Broadcast', value: 'Instant update to all members' },
          ],
          tip: 'Members can also use the daily Lucky Spin tab for casual, non-binding fun.',
        },
      ],
      member: [
        {
          id: 'member-step-1',
          numberLabel: '01',
          title: 'Sign in & select the Fund Member role',
          summary:
            'Create an account (or open your invite link directly) and choose Fund Member to access funds you belong to.',
          bullets: [
            'Opening an invite URL preserves your invite code automatically through sign-up.',
            'Customize your display name, avatar, short bio, and preferred color theme.',
            'Switch between Member and Admin roles anytime from your account panel.',
          ],
          screenPreviewTitle: 'Member Session & Preferences',
          screenPreviewLines: [
            { label: 'Active Role', value: 'Fund Member' },
            { label: 'Primary Theme', value: 'Midnight Obsidian' },
            { label: 'Invite Status', value: 'Ready to redeem' },
          ],
          tip: 'Email-bound invitations automatically verify that the signed-in email matches.',
        },
        {
          id: 'member-step-2',
          numberLabel: '02',
          title: 'Join a fund with your single-use invite',
          summary:
            'Click Join with Invite and enter the code shared by your fund admin to unlock the fund ledger.',
          bullets: [
            'Single-use codes prevent unauthorized sharing or duplicate claims.',
            'Immediately inspect pot totals, payment cadence, roster, and cycle timeline.',
            'Switch smoothly between multiple funds if you participate in more than one.',
          ],
          screenPreviewTitle: 'Invite Redemption',
          screenPreviewLines: [
            { label: 'Invite Format', value: 'HMZ-XXXX-XX' },
            { label: 'Access Control', value: 'One-time seat binding' },
            { label: 'Next Screen', value: 'Fund Overview & Timeline' },
          ],
          tip: 'Direct invite links pre-fill the join modal for you automatically.',
        },
        {
          id: 'member-step-3',
          numberLabel: '03',
          title: 'Confirm your period payment & watch status sync',
          summary:
            'After transferring your share to the admin, click Confirm My Payment so your seat updates for verification.',
          bullets: [
            'Your status flips immediately from Unpaid to Reported by Member.',
            'As soon as the admin approves receipt, your view updates live without refreshing.',
            'Track overall pot collection progress alongside fellow members.',
          ],
          screenPreviewTitle: 'Your Current Period Card',
          screenPreviewLines: [
            { label: 'Period Share', value: '2,000,000 Toman' },
            { label: 'Current State', value: 'Reported · Awaiting Admin' },
            { label: 'Pot Progress', value: '18,000,000 / 24,000,000' },
          ],
          tip: 'Every member sees the same transparent roster so everyone stays aligned.',
        },
        {
          id: 'member-step-4',
          numberLabel: '04',
          title: 'Follow live draw announcements & verify proof',
          summary:
            'When the admin runs the period draw, winners appear in real time along with the SHA-256 verification proof.',
          bullets: [
            'Inspect past period winners and verify commitment hashes right inside Fair Lottery.',
            'See clearly whether you are eligible in the upcoming draw or have already won this cycle.',
            'Enjoy one free daily spin in Lucky Spin while waiting for the next period.',
          ],
          screenPreviewTitle: 'Fair Draw & Proof Check',
          screenPreviewLines: [
            { label: 'Cycle Eligibility', value: 'Eligible for next draw' },
            { label: 'Proof Check', value: 'SHA-256 Commitment Match' },
            { label: 'Daily Bonus', value: '1 free Lucky Spin / day' },
          ],
          tip: 'Use the Verify Proof button inside Fair Lottery to recompute the SHA-256 hash in your browser.',
        },
      ],
    },
    faqTitle: 'Frequently Asked Questions',
    faqSubtitle: 'Clear answers to common questions from fund admins and participants.',
    faqs: [
      {
        id: 'faq-fairness',
        question: 'Can a member win twice in the same cycle?',
        answer:
          'No. Once a member wins a round in the active cycle, they are automatically excluded from subsequent draws in that cycle until every member has won once and a new cycle starts.',
      },
      {
        id: 'faq-proof',
        question: 'How does the SHA-256 cryptographic draw guarantee fairness?',
        answer:
          'Before selecting the winner, the sorted list of eligible member IDs is combined with a secure random seed and hashed using SHA-256. The commitment hash and seed are stored permanently so any member can independently verify the result.',
      },
      {
        id: 'faq-replace',
        question: 'What happens if a member leaves in the middle of a cycle?',
        answer:
          'The fund admin can open Members & Payments, click Replace on that member, enter the replacement email, and optionally transfer the current period payment state cleanly to the incoming member.',
      },
      {
        id: 'faq-spin',
        question: 'How is Fair Lottery different from Lucky Spin?',
        answer:
          'Fair Lottery is the official, admin-triggered period payout draw stored in the permanent fund ledger. Lucky Spin is a fun daily 1-spin-per-day member feature and never alters official payout turns.',
      },
    ],
    footerCtaTitle: 'Ready to launch your transparent savings fund?',
    footerCtaSubtitle: 'Create a fund in under a minute or redeem your invite code to join.',
    footerCtaAuth: 'Sign In or Create Account',
    footerCtaAdmin: 'Create a New Fund',
    footerCtaMember: 'Join with Invite Code',
  },
};

export function getPortfolioCopy(lang: Language): PortfolioCopy {
  return PORTFOLIO_COPY[lang];
}
