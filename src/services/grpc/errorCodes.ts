import { Code } from '@connectrpc/connect';

export type ErrorLanguage = 'fa' | 'en';

const DOMAIN_ERROR_MESSAGES: Record<string, Record<ErrorLanguage, string>> = {
  'GENERAL.UNHANDLED_ERROR': {
    fa: 'خطای غیرمنتظره‌ای در سرور رخ داد. لطفاً دوباره تلاش کنید.',
    en: 'An unexpected server error occurred. Please try again.',
  },
  'AUTH.OAUTH_EMAIL_UNVERIFIED': {
    fa: 'ابتدا ایمیل حساب خود را در گوگل تأیید کنید و دوباره وارد شوید.',
    en: 'Verify your email with Google before signing in again.',
  },
  'AUTH.REGISTRATION_PROOF_INVALID': {
    fa: 'ایمیل و شماره واردشده را دوباره تأیید کنید.',
    en: 'Verify each supplied contact again.',
  },
  'AUTH.PRIMARY_LOGIN_REQUIRED': {
    fa: 'ورود دومرحله‌ای فعال است. ابتدا با رمز عبور یا گوگل وارد شوید.',
    en: 'Two-factor authentication is enabled. Sign in with your password or Google first.',
  },
  'AUTH.INVALID_CREDENTIALS': {
    fa: 'نام کاربری یا رمز عبور اشتباه است.',
    en: 'Invalid username or password.',
  },
  'AUTH.ACCOUNT_SUSPENDED': {
    fa: 'حساب کاربری شما موقتاً تعلیق شده است.',
    en: 'Your account is currently suspended.',
  },
  'AUTH.ACCOUNT_BANNED': {
    fa: 'حساب کاربری شما مسدود شده است.',
    en: 'Your account has been permanently banned.',
  },
  'AUTH.INVALID_TOKEN': {
    fa: 'نشست شما معتبر نیست. لطفاً دوباره وارد شوید.',
    en: 'Your session is invalid. Please sign in again.',
  },
  'AUTH.TOKEN_EXPIRED': {
    fa: 'نشست شما منقضی شده است. لطفاً دوباره وارد شوید.',
    en: 'Your session has expired. Please sign in again.',
  },
  'AUTH.SESSION_REVOKED': {
    fa: 'این نشست لغو شده است. لطفاً دوباره وارد شوید.',
    en: 'This session has been revoked. Please sign in again.',
  },
  'AUTH.SESSION_EXPIRED': {
    fa: 'نشست شما منقضی شده است. لطفاً دوباره وارد شوید.',
    en: 'This session has expired. Please sign in again.',
  },
  'AUTH.TOKEN_REUSE_DETECTED': {
    fa: 'تلاش مشکوک به استفاده مجدد از توکن شناسایی شد. لطفاً دوباره وارد شوید.',
    en: 'Session security check failed. Please sign in again.',
  },
  'AUTH.ACCOUNT_LOCKED': {
    fa: 'حساب کاربری شما موقتاً قفل یا مسدود شده است.',
    en: 'Your account is temporarily locked or suspended.',
  },
  'AUTH.INVALID_OTP': {
    fa: 'کد تایید واردشده نامعتبر یا منقضی شده است.',
    en: 'The verification code is invalid or expired.',
  },
  'AUTH.INVALID_OTP_CODE': {
    fa: 'فرمت کد تایید معتبر نیست.',
    en: 'OTP code format is invalid.',
  },
  'AUTH.OTP_INVALID_OR_EXPIRED': {
    fa: 'کد تایید نامعتبر یا منقضی شده است.',
    en: 'Verification code is invalid or has expired.',
  },
  'AUTH.OTP_COOLDOWN_ACTIVE': {
    fa: 'لطفاً پیش از درخواست مجدد کد تایید کمی صبر کنید.',
    en: 'Please wait before requesting another verification code.',
  },
  'AUTH.OTP_MAX_ATTEMPTS_EXCEEDED': {
    fa: 'تعداد تلاش‌های اشتباه بیش از حد مجاز بود. کد جدیدی درخواست کنید.',
    en: 'Maximum verification attempts exceeded. Please request a new code.',
  },
  'AUTH.OTP_DELIVERY_FAILED': {
    fa: 'ارسال کد تایید ناموفق بود. کمی بعد دوباره تلاش کنید.',
    en: 'Failed to deliver verification code. Please try again shortly.',
  },
  'AUTH.OTP_RATE_LIMITED': {
    fa: 'تعداد درخواست‌های کد تایید زیاد بوده است. کمی صبر کنید.',
    en: 'Too many verification code requests. Please wait a moment.',
  },
  'AUTH.OAUTH_TOKEN_VERIFICATION_FAILED': {
    fa: 'احراز هویت با سرویس‌دهنده خارجی تایید نشد.',
    en: 'OAuth ID token could not be verified.',
  },
  'AUTH.OAUTH_REGISTRATION_TOKEN_INVALID_OR_EXPIRED': {
    fa: 'زمان تکمیل ثبت‌نام OAuth به پایان رسیده است. دوباره تلاش کنید.',
    en: 'OAuth registration session has expired. Please try again.',
  },
  'USER.NOT_FOUND': {
    fa: 'کاربر مورد نظر یافت نشد.',
    en: 'User not found.',
  },
  'USER.PROFILE_NOT_FOUND': {
    fa: 'پروفایل کاربری یافت نشد.',
    en: 'User profile was not found.',
  },
  'USER.ALREADY_EXISTS': {
    fa: 'حسابی با این مشخصات از قبل وجود دارد.',
    en: 'An account with these details already exists.',
  },
  'USER.USERNAME_ALREADY_TAKEN': {
    fa: 'این نام کاربری قبلاً انتخاب شده است.',
    en: 'This username is already taken.',
  },
  'USER.EMAIL_ALREADY_TAKEN': {
    fa: 'حسابی با این ایمیل از قبل ثبت شده است.',
    en: 'An account with this email already exists.',
  },
  'USER.PHONE_NUMBER_ALREADY_TAKEN': {
    fa: 'حسابی با این شماره موبایل از قبل ثبت شده است.',
    en: 'An account with this phone number already exists.',
  },
  'USER.INVALID_USERNAME': {
    fa: 'نام کاربری باید بین ۳ تا ۵۰ کاراکتر مجاز باشد.',
    en: 'Username must be between 3 and 50 allowed characters.',
  },
  'USER.INVALID_EMAIL': {
    fa: 'فرمت ایمیل واردشده معتبر نیست.',
    en: 'Email format is invalid.',
  },
  'USER.INVALID_PHONE_NUMBER': {
    fa: 'فرمت شماره موبایل معتبر نیست.',
    en: 'Phone number format is invalid.',
  },
  'USER.INVALID_PASSWORD': {
    fa: 'رمز عبور باید حداقل ۸ و حداکثر ۱۲۸ کاراکتر باشد.',
    en: 'Password must be between 8 and 128 characters.',
  },
  'USER.INVALID_FIRST_NAME': {
    fa: 'وارد کردن نام الزامی است.',
    en: 'First name is required.',
  },
  'USER.INVALID_LAST_NAME': {
    fa: 'وارد کردن نام خانوادگی الزامی است.',
    en: 'Last name is required.',
  },
  'USER.MISSING_CONTACT_METHOD': {
    fa: 'حداقل یک ایمیل یا شماره موبایل باید وارد شود.',
    en: 'At least an email address or phone number is required.',
  },
  'USER.UNDERAGE': {
    fa: 'برای عضویت در اکیپ باید حداقل ۱۸ سال سن داشته باشید.',
    en: 'You must be at least 18 years old.',
  },
  'USER.INVALID_BIRTH_DATE': {
    fa: 'تاریخ تولد واردشده معتبر نیست (فرمت صحیح: YYYY-MM-DD).',
    en: 'Birth date is invalid (expected YYYY-MM-DD).',
  },
  'USER.REFERRAL_CODE_NOT_FOUND': {
    fa: 'کد دعوت واردشده معتبر نیست.',
    en: 'The referral code does not exist.',
  },
  'USER.REGISTRATION_IN_PROGRESS': {
    fa: 'درخواست ثبت‌نام در حال پردازش است. لطفاً صبر کنید.',
    en: 'Registration is already being processed.',
  },
  'EKIP.NOT_FOUND': {
    fa: 'اکیپ مورد نظر یافت نشد.',
    en: 'Ekip not found.',
  },
  'EKIP.FULL': {
    fa: 'ظرفیت این اکیپ تکمیل شده است.',
    en: 'This Ekip is already full.',
  },
  'BILLING.PAYMENT_EXPIRED': {
    fa: 'زمان انجام این پرداخت منقضی شده است.',
    en: 'This payment session has expired.',
  },
  'BILLING.INSUFFICIENT_BALANCE': {
    fa: 'موجودی کیف پول برای انجام این تراکنش کافی نیست.',
    en: 'Insufficient wallet balance for this transaction.',
  },
  'MEDIA.UPLOAD_EXPIRED': {
    fa: 'لینک آپلود فایل منقضی شده است. لطفاً دوباره تلاش کنید.',
    en: 'Upload URL expired. Please try again.',
  },
  'NETWORK.UNAVAILABLE': {
    fa: 'ارتباط با سرور برقرار نشد. اتصال اینترنت را بررسی کنید.',
    en: 'Could not reach the server. Please check your connection.',
  },
  'NETWORK.TIMEOUT': {
    fa: 'زمان پاسخ‌گویی سرور به پایان رسید. دوباره تلاش کنید.',
    en: 'The request timed out. Please try again.',
  },
};

const GRPC_CODE_FALLBACKS: Record<number, Record<ErrorLanguage, string>> = {
  [Code.InvalidArgument]: {
    fa: 'اطلاعات واردشده معتبر نیست.',
    en: 'The submitted input is invalid.',
  },
  [Code.NotFound]: {
    fa: 'مورد درخواستی یافت نشد.',
    en: 'The requested item was not found.',
  },
  [Code.FailedPrecondition]: {
    fa: 'این عملیات در وضعیت فعلی امکان‌پذیر نیست.',
    en: 'This action cannot be completed in the current state.',
  },
  [Code.AlreadyExists]: {
    fa: 'این مورد از قبل ثبت شده است.',
    en: 'This record already exists.',
  },
  [Code.Unauthenticated]: {
    fa: 'برای ادامه باید وارد حساب کاربری خود شوید.',
    en: 'Please sign in to continue.',
  },
  [Code.PermissionDenied]: {
    fa: 'شما مجوز انجام این عملیات را ندارید.',
    en: 'You do not have permission to perform this action.',
  },
  [Code.ResourceExhausted]: {
    fa: 'تعداد درخواست‌ها بیش از حد مجاز است. کمی بعد تلاش کنید.',
    en: 'Too many requests. Please try again shortly.',
  },
  [Code.Unavailable]: {
    fa: 'سرور در حال حاضر در دسترس نیست.',
    en: 'Server is currently unavailable.',
  },
  [Code.DeadlineExceeded]: {
    fa: 'پاسخ سرور بیش از حد طول کشید.',
    en: 'The server took too long to respond.',
  },
  [Code.Canceled]: {
    fa: 'درخواست لغو شد.',
    en: 'The request was canceled.',
  },
  [Code.Internal]: {
    fa: 'خطای داخلی سرور رخ داد.',
    en: 'An internal server error occurred.',
  },
};

export function resolveGrpcErrorMessage(
  code: Code,
  errorCode: string | null,
  rawMessage: string,
  language: ErrorLanguage = 'fa'
): string {
  if (errorCode) {
    const exact = DOMAIN_ERROR_MESSAGES[errorCode];
    if (exact) {
      return exact[language];
    }
  }

  const trimmedRaw = rawMessage.trim();
  if (trimmedRaw && !trimmedRaw.startsWith('HTTP ') && !trimmedRaw.includes('missing response body')) {
    return trimmedRaw;
  }

  const fallback = GRPC_CODE_FALLBACKS[code];
  if (fallback) {
    return fallback[language];
  }

  return language === 'fa'
    ? 'خطایی در ارتباط با سرور رخ داد.'
    : 'An error occurred while communicating with the server.';
}
