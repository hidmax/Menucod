export type AuthFieldErrors = Record<string, string[] | undefined>;

export type AuthFormState = {
  status: "idle" | "error" | "success";
  /** Общее сообщение для пользователя. */
  message?: string;
  /** Ошибки конкретных полей формы. */
  fieldErrors?: AuthFieldErrors;
  /**
   * Только для разработки: прямая ссылка сброса пароля, когда SMTP не настроен.
   * В production никогда не заполняется.
   */
  devResetUrl?: string;
};

export const INITIAL_AUTH_STATE: AuthFormState = { status: "idle" };
