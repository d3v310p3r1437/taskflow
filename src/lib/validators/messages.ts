/**
 * Shared Mongolian Zod error messages.
 *
 * Usage in schemas:
 *   z.string().min(1, m.required)
 *   z.string().email(m.email)
 *   z.string().min(2, m.min(2))
 *   z.coerce.number().min(0, m.minNumber(0))
 */
export const m = {
  required:     "Энэ талбарыг бөглөнө үү.",
  email:        "Зөв и-мэйл хаяг оруулна уу.",
  number:       "Тоо оруулна уу.",
  hexColor:     "Зөв өнгийн код оруулна уу (#rrggbb).",
  url:          "Зөв URL хаяг оруулна уу.",
  enum:         "Зөв утга сонгоно уу.",
  uuid:         "Зөв ID оруулна уу.",
  min:          (n: number) => `Хамгийн багадаа ${n} тэмдэгт оруулна уу.`,
  max:          (n: number) => `Хамгийн ихдээ ${n} тэмдэгт оруулна уу.`,
  minNumber:    (n: number) => `${n}-с багагүй тоо оруулна уу.`,
  maxNumber:    (n: number) => `${n}-с ихгүй тоо оруулна уу.`,
  exactLength:  (n: number) => `Яг ${n} тэмдэгт оруулна уу.`,
  integer:      "Бүхэл тоо оруулна уу.",
  registerNo:   "Регистрийн дугаар буруу байна. (Жишээ: УБ95123456)",
  duplicate:    (field: string) => `${field} аль хэдийн бүртгэлтэй байна.`,
  minItems:     (n: number) => `Хамгийн багадаа ${n} зүйл сонгоно уу.`,
  dateInvalid:  "Огноо буруу форматтай байна.",
  datePast:     "Өнгөрсөн огноо зааж болохгүй.",
};
