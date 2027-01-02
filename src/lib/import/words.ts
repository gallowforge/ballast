/**
 * The words statements use, in the languages most bank exports are written in. Nothing here names
 * a bank: these are the ordinary words for "date", "amount", "balance" and so on, so one reader
 * serves a statement from anywhere. A heading in a language that is not listed still works: the
 * columns are then worked out from their values, and can be set by hand.
 *
 * Words are compared after `fold`, so case, accents and spacing never matter.
 */

/** Lower case, without accents or other marks, and with the Turkish dotless i as a plain i. */
export function fold(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/\u0131/g, 'i');
}

/** A heading as a key: folded, letters only, no spaces ("Posting  Date:" and "posting date"). */
export function key(text: string): string {
  return fold(text).replace(/[^\p{L}]/gu, '');
}

export type HeadingRole =
  | 'valueDate'
  | 'date'
  | 'description'
  | 'debit'
  | 'credit'
  | 'amount'
  | 'balance'
  | 'currency'
  | 'reference'
  | 'type';

/** Heading words by role. Order matters: the first role that lists a heading takes it. */
export const HEADINGS: [HeadingRole, string][] = [
  [
    'valueDate',
    `value date|val date|value dt|effective date
     valuta|wertstellung|valutadatum|wert
     date de valeur|date valeur
     fecha valor|fecha de valor
     data valor|data-valor
     data valuta
     rentedatum
     valor tarihi
     data waluty
     valutadag|rentedato
     дата валютирования
     تاريخ القيمة|تاريخ الاستحقاق
     起息日`,
  ],
  [
    'date',
    `date|transaction date|posting date|post date|posted date|txn date|trans date|tran date|booking date|entry date|completed date|started date|date posted
     datum|buchungstag|buchungsdatum|buchung
     date operation|date de l operation|date comptable|date d operation
     fecha|fecha operacion|fecha de operacion|fecha contable|fecha de la operacion|fecha movimiento
     data|data lancamento|data movimento|data mov|data do movimento|data operacao
     data operazione|data contabile
     boekdatum|transactiedatum|boekingsdatum
     tarih|islem tarihi
     tanggal|tanggal transaksi|tgl|tarikh
     data operacji|data transakcji|data ksiegowania
     bokforingsdag|transaktionsdag|bokforingsdatum|transaktionsdatum|dato|bogforingsdato|bokfort|paivamaara|kirjauspaiva
     datum zauctovani|datum provedeni|konyveles datuma|datum knjizenja
     дата|дата операции|дата проводки|дата транзакции
     التاريخ|تاريخ|تاريخ العملية|تاريخ المعاملة|تاريخ الحركة|تاريخ القيد
     תאריך
     日期|交易日期|交易日|记账日期|記帳日期|入账日期|入帳日期
     日付|取引日|お取引日|年月日|ご利用日
     거래일|거래일자|거래일시|날짜|일자
     दिनांक|तारीख
     วันที่
     ngay|ngay giao dich`,
  ],
  [
    'description',
    `description|details|transaction details|narrative|narration|particulars|remarks|memo|payee|merchant|transaction description|name|transaction|counterparty
     verwendungszweck|buchungstext|beschreibung|text|empfanger|auftraggeber empfanger|beguenstigter zahlungspflichtiger|begunstigter zahlungspflichtiger|zahlungsempfanger
     libelle|designation|nature de l operation|detail|libelle operation
     concepto|descripcion|detalle|movimiento
     descricao|historico|descritivo|lancamento
     descrizione|causale|descrizione operazione
     omschrijving|naam omschrijving|mededelingen|naam
     aciklama|islem aciklamasi
     keterangan|uraian|deskripsi|butiran
     opis|opis operacji|tytul|opis transakcji
     beskrivning|meddelande|tekst|beskrivelse|selite|saaja maksaja
     popis|zprava pro prijemce|kozlemeny
     описание|назначение платежа|описание операции|детали|назначение
     الوصف|البيان|التفاصيل|وصف|بيان|تفاصيل|تفاصيل العملية|الشرح
     תיאור|פרטים
     摘要|交易摘要|说明|說明|备注|備註|交易说明|交易描述|对方户名
     お取引内容|内容|取引内容|ご利用店名
     적요|내용|거래내용|기재내용
     विवरण
     รายการ
     dien giai|noi dung`,
  ],
  [
    'debit',
    `debit|debits|withdrawal|withdrawals|money out|paid out|dr|debit amount|amount debit|out|payments
     soll|lastschrift|ausgang|belastung|ausgaben
     debe|cargo|cargos|debito|retiros|retiro
     saida|saidas
     uscite|addebiti|dare|addebito
     af|debet
     borc
     keluar|mutasi debet
     obciazenia|obciazenie|wyplaty|winien
     uttag|ud|ut|otto
     расход|дебет|списание
     مدين|سحب|المدين|السحب|مسحوبات|خصم
     חובה
     支出|借方|支出金额|支出金額|借方金额|借方金額|借方发生额|借方發生額|提款
     お支払金額|お支払い金額|支払金額|お引出し|お引出金額|出金|出金金額
     출금|출금액|출금금액|찾으신금액
     निकासी|डेबिट
     ถอน
     ghi no`,
  ],
  [
    'credit',
    `credit|credits|deposit|deposits|money in|paid in|cr|credit amount|amount credit|in|receipts
     haben|gutschrift|eingang|einnahmen
     haber|abono|abonos|credito|depositos|deposito
     entrada|entradas
     entrate|accrediti|avere|accredito
     bij
     alacak
     kredit|masuk|mutasi kredit
     uznania|uznanie|wplaty|ma
     insattning|ind|inn|pano
     приход|кредит|зачисление|поступление
     دائن|إيداع|ايداع|الدائن|الإيداع|إيداعات
     זכות
     收入|贷方|貸方|收入金额|收入金額|贷方金额|貸方金額|贷方发生额|貸方發生額|存入
     お預り金額|お預かり金額|預入金額|お預入れ|入金|入金金額
     입금|입금액|입금금액|맡기신금액
     जमा|क्रेडिट
     ฝาก
     ghi co`,
  ],
  [
    'amount',
    `amount|transaction amount|value|amt|sum
     betrag|umsatz
     montant
     importe|monto|cantidad
     valor|montante|quantia
     importo
     bedrag
     tutar|islem tutari
     jumlah|nominal|mutasi
     kwota|kwota operacji
     belopp|belob|beløb|beløp|summa|maara
     castka|osszeg|iznos
     сумма|сумма операции
     المبلغ|مبلغ|القيمة
     סכום
     金额|金額|交易金额|交易金額|发生额|發生額
     取引金額|お取引金額|ご利用金額
     금액|거래금액
     राशि
     จำนวนเงิน
     so tien`,
  ],
  [
    'balance',
    `balance|running balance|available balance|ledger balance|book balance|closing balance
     saldo|kontostand
     solde
     bakiye
     saldo po operacji
     zustatek|egyenleg|stanje
     остаток|баланс|сальдо
     الرصيد|رصيد
     יתרה
     余额|餘額|账户余额|帳戶餘額
     残高|差引残高|お取引後残高
     잔액|거래후잔액
     शेष|बैलेंस|शेष राशि
     ยอดคงเหลือ
     so du`,
  ],
  [
    'currency',
    `currency|ccy|curr
     wahrung|waehrung
     devise
     moneda|divisa
     moeda
     para birimi|doviz
     mata uang
     waluta
     mena|penznem
     валюта
     العملة|عملة
     מטבע
     币种|幣別|货币|貨幣
     通貨
     통화`,
  ],
  [
    'reference',
    `reference|ref|ref no|reference no|reference number|cheque no|check no|transaction id|txn id|doc no|check or slip
     referenz|belegnummer
     referencia|numero de referencia|documento|n documento
     riferimento
     referentie|kenmerk
     referans|dekont no|fis no
     referensi|no referensi
     numer referencyjny|referencje
     референс|номер документа|номер операции
     المرجع|رقم المرجع|مرجع
     אסמכתא
     流水号|交易流水号|凭证号|參考編號
     照会番号|取引番号
     거래번호`,
  ],
  [
    'type',
    `type|dr cr|debit credit|transaction type|cr dr|d c|credit debit
     soll haben|s h|umsatzart|buchungsart
     sens
     tipo|tipo de movimiento|segno
     af bij|debet credit
     borc alacak|b a
     тип|тип операции
     النوع|نوع العملية
     借贷标志|借貸|收支
     入出金`,
  ],
];

/** What a "debit or credit" cell says for money out. */
export const OUT_WORDS = `d|dr|db|debit|withdrawal|out|payment
  s|soll|lastschrift|belastung|ausgang
  debito|debe|cargo|retiro|saida|addebito|dare|uscita
  af|debet|borc|keluar|winien|obciazenie|uttag
  расход|дебет|списание
  مدين|سحب|خصم
  借|支出|出金|출금`;

/** What a "debit or credit" cell says for money in. */
export const IN_WORDS = `c|cr|credit|deposit|in
  h|haben|gutschrift|eingang
  credito|haber|abono|deposito|entrada|accredito|avere
  bij|alacak|kredit|masuk|ma|uznanie|insattning
  приход|кредит|зачисление
  دائن|إيداع|ايداع
  贷|貸|收入|入金|입금`;

/** The line that states the balance before the first transaction. */
export const OPENING_WORDS = `opening balance|balance brought forward|brought forward|previous balance|balance b/fwd|start balance|beginning balance
  anfangssaldo|alter kontostand|alter saldo|saldovortrag
  solde precedent|ancien solde|solde initial|solde anterieur
  saldo anterior|saldo inicial
  saldo iniziale|saldo precedente
  beginsaldo|vorig saldo
  devreden bakiye|acilis bakiyesi
  saldo awal
  saldo poczatkowe
  ingaende saldo|primo saldo|alkusaldo
  входящий остаток|начальный остаток
  الرصيد الافتتاحي|رصيد افتتاحي|الرصيد السابق|رصيد سابق|رصيد مدور
  期初余额|期初餘額|上期余额|上期餘額|承前页|承前頁
  前月繰越|繰越残高|前回残高
  전월이월|이월잔액`;

/** Opening lines named by one everyday word, which mean a balance only when they stand alone. */
export const CARRIED_WORDS = `ubertrag|report`;

/** The line that states the balance after the last transaction. */
export const CLOSING_WORDS = `closing balance|balance carried forward|carried forward|ending balance|end balance
  endsaldo|neuer kontostand|neuer saldo
  nouveau solde|solde final
  saldo final|saldo actual
  saldo finale
  eindsaldo|nieuw saldo
  kapanis bakiyesi
  saldo akhir
  saldo koncowe
  utgaende saldo|ultimo saldo|loppusaldo
  исходящий остаток|конечный остаток
  الرصيد الختامي|رصيد الإقفال|رصيد ختامي|الرصيد النهائي
  期末余额|期末餘額
  次月繰越|次頁繰越
  차월이월`;

/** A line of totals, which is not a transaction. */
export const TOTAL_WORDS = `total|totals|sub total|subtotal|grand total
  summe|gesamt|totaux|suma|totale|totaal|toplam|razem|итого|المجموع|الإجمالي|合计|合計|합계`;

/** Splits one of the lists above into folded phrases. */
export function phrases(list: string): string[] {
  return list
    .split(/[|\n]/)
    .map((w) => fold(w).replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}
