#!/usr/bin/env python3
"""Build the fictional test spreadsheet for the clinic booking bot.

The workbook follows the layout described in docs/decisions/data-storage.md.
Everything an administrator sees is in Ukrainian and human-readable: sheet
names, column headers, "так"/"ні" instead of TRUE/FALSE, statuses as words,
and drop-down lists wherever a value must come from another sheet. Data is
invented (three test doctors, made-up clients, fake Telegram ids).

Upload the result to Google Drive and open it as a Google Sheet.

Usage:
    python3 scripts/make_test_spreadsheet.py [output.xlsx]

Requires openpyxl (pip install openpyxl). The default output path is
data/clinic-test-spreadsheet.xlsx (*.xlsx files are git-ignored).
"""
import sys
from datetime import date, datetime, time
from pathlib import Path

from openpyxl import Workbook
from openpyxl.formatting.rule import FormulaRule
from openpyxl.styles import Font, PatternFill
from openpyxl.worksheet.datavalidation import DataValidation

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "data/clinic-test-spreadsheet.xlsx")

LAST = 500          # appointments: formulas, validation and formatting cover rows 2..LAST
REF_LAST = 200      # reference sheets: drop-downs read rows 2..REF_LAST
CLIENTS_LAST = 1000

YES, NO = "так", "ні"
CONFIRMED, CANCELLED = "Підтверджено", "Скасовано"
DAYS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Нд"]

HEADER_FONT = Font(bold=True)
HEADER_FILL = PatternFill("solid", fgColor="DDEBF7")
BUSY_FILL = PatternFill("solid", bgColor="F4B084")


def t(h, m=0):
    return time(h, m)


def client_label(last, first, phone):
    """The text shown in the client drop-down; matches the formula in Списки!C."""
    return f"{last} {first} · {phone}"


def add_sheet(wb, title, header, rows, widths=None):
    """Create a sheet with a bold header row, the given rows and a frozen top row."""
    ws = wb.create_sheet(title)
    ws.append(header)
    for row in rows:
        ws.append(row)
    for cell in ws[1]:
        cell.font = HEADER_FONT
        cell.fill = HEADER_FILL
    ws.freeze_panes = "A2"
    for i, w in enumerate(widths or [], start=1):
        ws.column_dimensions[ws.cell(row=1, column=i).column_letter].width = w
    return ws


def dropdown(ws, cols, source, last):
    """Add a list validation (reject anything outside the list) to the given columns."""
    dv = DataValidation(type="list", formula1=source, allow_blank=True, showErrorMessage=True,
                        errorTitle="Недопустиме значення", error="Оберіть значення зі списку.")
    for col in cols:
        dv.add(f"{col}2:{col}{last}")
    ws.add_data_validation(dv)


def ref(sheet, col, last=REF_LAST):
    """Absolute range of a reference column, for drop-down sources."""
    return f"='{sheet}'!${col}$2:${col}${last}"


YES_NO = f'"{YES},{NO}"'
# Room value in "Процедури-Кабінети" and "Правила процедур" meaning "every room".
ANY_ROOM = "Будь-який"
# Procedure value in "Правила-Процедури" meaning "every procedure" (a rule for the whole room).
ANY_PROC = "Будь-яка"
# Rule kinds of "Правила процедур". Each kind defines its own values (see design.md, "Rule contract").
KIND_MAX = "Макс. одночасно"            # value: integer >= 1; procedures: the set counted together
KIND_SPEC = "Потрібен фахівець весь час"  # value: так; procedures: specific ones, never "Будь-яка"
RULES_LAST = 200    # last row of "Правила процедур" used by the drop-downs
LINKS_LAST = 1000   # last row of "Правила-Процедури" used by the drop-downs

# Fictional physiotherapy procedures (the owner's real rules are not used here).
PHYSIO = ["ЕФ", "СМТ", "Міостимуляція", "Магнітотерапія", "Дарсонваль", "УЗ"]
MANUAL = ["Дарсонваль", "УЗ"]   # procedures that need a specialist for the whole visit

wb = Workbook()
wb.remove(wb.active)

# --- Про таблицю (readme) --------------------------------------------------
readme = wb.create_sheet("Про таблицю")
for line in [
    "ТЕСТОВА ТАБЛИЦЯ для бота запису до клініки. УСІ ДАНІ ВИГАДАНІ.",
    "",
    "Записи — головний лист: один рядок = один запис. З нього працює бот. Тут можна правити вручну.",
    "Розклад дня — лише для перегляду: оберіть дату в клітинці B1, побачите зайняті півгодини по лікарях.",
    "Клієнти, Лікарі, Кабінети, Процедури та інші довідники — з них беруться значення у випадних списках.",
    "Список («Списки») складається формулами для випадних списків; не чіпайте його, дані вносьте в довідники.",
    "Нового клієнта чи лікаря спочатку додайте у відповідний довідник, потім обирайте його в Записах.",
    "Перевірку запису (чи можна так записати) виконує бот, у таблиці вона не рахується.",
    "",
    "Скасовані записи не блокують час і не перевіряються.",
    "",
    "Кабінети процедури задаються в листі «Процедури-Кабінети»: один рядок = процедура + кабінет.",
    "Рядок із кабінетом «Будь-який» (Консультація, Первинний огляд, Чистка обличчя) дозволяє процедуру в будь-якому кабінеті.",
    "Якщо для процедури є і «Будь-який», і конкретні кабінети, діє «Будь-який». Без жодного рядка процедуру не можна поставити ні в який кабінет.",
    "",
    "Правила процедур: лист «Правила процедур» (№, кабінет або «Будь-який», вид правила, значення) і лист «Правила-Процедури» (до яких процедур належить правило: № правила + процедура або «Будь-яка»).",
    "Вид «Макс. одночасно»: скільки записів усіх пов'язаних процедур разом можуть іти одночасно в кабінеті. Процедура «Будь-яка» = місткість кабінету.",
    "Кабінет, для якого немає правила «Макс. одночасно» з процедурою «Будь-яка», приймає один запис за раз.",
    "Вид «Потрібен фахівець весь час» (значення «так»): лікар зайнятий весь запис і не може мати два такі записи одночасно. Процедура без такого правила лікаря не займає.",
    "Усі правила, що стосуються запису, діють разом; жодне правило не скасовує інше. «Будь-який» кабінет = правило діє в кожному кабінеті.",
    "",
    "Припущення без підтвердження клініки: 20 хвилин на фізіопроцедури; апаратні процедури лікаря не займають; ручні враховуються в місткості кабінету.",
]:
    readme.append([line])
readme.column_dimensions["A"].width = 110

# --- Записи (appointments) -------------------------------------------------
CL = {
    1: ("Іваненко", "Іван", "+380 50 000 00 01", "Постійний клієнт"),
    2: ("Іваненко", "Іван", "+380 67 000 00 02", "Тезка клієнта вище"),
    3: ("Петренко", "Марія", "+380 50 000 00 03", ""),
    4: ("Сидоренко", "Ольга", "+380 63 000 00 04", ""),
    5: ("Мельник", "Анна", "+380 97 000 00 05", ""),
    6: ("Гончар", "Петро", "+380 99 000 00 06", ""),
}
lab = {k: client_label(*v[:3]) for k, v in CL.items()}
A_, B_ = "Тест Адмін А", "Тест Адмін Б"
D = date
appt_header = ["№", "Дата", "Початок", "Кінець", "Лікар", "Кабінет", "Клієнт", "Процедура",
               "Ціна, грн", "Статус", "Хто створив", "Створено"]
appts = [
    [1, D(2026, 12, 1), t(10), t(11), "Коваль", "Кабінет 1", lab[1], "Масаж", 800, CONFIRMED, A_, datetime(2026, 11, 30, 9, 0)],
    [2, D(2026, 12, 1), t(10), t(10, 45), "Шевчук", "Кабінет 3", lab[3], "Лазерна епіляція", 1200, CONFIRMED, A_, datetime(2026, 11, 30, 9, 5)],
    [3, D(2026, 12, 1), t(11), t(11, 30), "Коваль", "Кабінет 1", lab[4], "Консультація", 500, CONFIRMED, B_, datetime(2026, 11, 30, 9, 10)],
    [4, D(2026, 12, 2), t(14), t(15), "Бондар", "Кабінет 2", lab[5], "Мезотерапія", 1500, CONFIRMED, B_, datetime(2026, 11, 30, 10, 0)],
    [5, D(2026, 12, 2), t(15), t(16), "Бондар", "Кабінет 1", lab[6], "Масаж", 800, CANCELLED, A_, datetime(2026, 11, 30, 10, 5)],
    # rows 6-9 are broken on purpose (doctor busy, wrong skill, wrong room, outside working hours);
    # the check code (n8n/check-appointment.js) reports them
    [6, D(2026, 12, 1), t(10, 30), t(11, 30), "Коваль", "Кабінет 2", lab[2], "Масаж", 800, CONFIRMED, A_, datetime(2026, 11, 30, 11, 0)],
    [7, D(2026, 12, 3), t(12), t(13), "Шевчук", "Кабінет 2", lab[6], "Масаж", 800, CONFIRMED, B_, datetime(2026, 11, 30, 11, 5)],
    [8, D(2026, 12, 3), t(14), t(15), "Коваль", "Кабінет 3", lab[5], "Масаж", 800, CONFIRMED, B_, datetime(2026, 11, 30, 11, 10)],
    [9, D(2026, 12, 3), t(9), t(10), "Бондар", "Кабінет 1", lab[3], "Масаж", 800, CONFIRMED, A_, datetime(2026, 11, 30, 11, 15)],
    # "any room" procedures booked into different rooms, both valid
    [10, D(2026, 12, 2), t(13), t(13, 20), "Коваль", "Кабінет 3", lab[4], "Первинний огляд", 300, CONFIRMED, A_, datetime(2026, 11, 30, 11, 20)],
    [11, D(2026, 12, 2), t(16), t(17), "Бондар", "Кабінет 1", lab[1], "Чистка обличчя", 900, CONFIRMED, B_, datetime(2026, 11, 30, 11, 25)],
]


ws = add_sheet(wb, "Записи", appt_header, appts, [5, 12, 9, 9, 12, 12, 38, 22, 10, 14, 16, 18])

for row in ws.iter_rows(min_row=2, max_row=LAST):
    row[1].number_format = "YYYY-MM-DD"
    row[2].number_format = "HH:MM"
    row[3].number_format = "HH:MM"
    row[11].number_format = "YYYY-MM-DD HH:MM"

dropdown(ws, ["E"], ref("Лікарі", "A"), LAST)
dropdown(ws, ["F"], ref("Кабінети", "A"), LAST)
dropdown(ws, ["G"], ref("Списки", "C", CLIENTS_LAST), LAST)
dropdown(ws, ["H"], ref("Процедури", "A"), LAST)
dropdown(ws, ["J"], f'"{CONFIRMED},{CANCELLED}"', LAST)
dropdown(ws, ["K"], ref("Адміни", "A"), LAST)

dv_date = DataValidation(type="date", operator="greaterThan", formula1="36526", allow_blank=True,
                         showErrorMessage=True, errorTitle="Недопустима дата", error="Введіть дату, напр. 2026-12-01.")
dv_date.add(f"B2:B{LAST}")
ws.add_data_validation(dv_date)
dv_time = DataValidation(type="time", operator="between", formula1="0", formula2="0.999988", allow_blank=True,
                         showErrorMessage=True, errorTitle="Недопустимий час", error="Введіть час, напр. 14:30.")
dv_time.add(f"C2:D{LAST}")
ws.add_data_validation(dv_time)

# --- Розклад дня (read-only human view) ------------------------------------
view = wb.create_sheet("Розклад дня")
view["A1"] = "Дата:"
view["A1"].font = HEADER_FONT
view["B1"] = date(2026, 12, 1)
view["B1"].number_format = "YYYY-MM-DD"
view["C1"] = "← змініть дату; лист лише для перегляду, бот його не читає"
view["A3"] = "Час"
MAX_DOCTORS = 6
doc_cols = [view.cell(row=3, column=2 + i).column_letter for i in range(MAX_DOCTORS)]
for i, col in enumerate(doc_cols):
    view[f"{col}3"] = f"=IF('Лікарі'!A{2 + i}=\"\",\"\",'Лікарі'!A{2 + i})"
    view.column_dimensions[col].width = 14
for cell in view[3]:
    cell.font = HEADER_FONT
    cell.fill = HEADER_FILL
view.column_dimensions["A"].width = 10
first, count = 4, 0
for minutes in range(9 * 60, 20 * 60, 30):
    r = first + count
    view[f"A{r}"] = t(minutes // 60, minutes % 60)
    view[f"A{r}"].number_format = "HH:MM"
    for col in doc_cols:
        view[f"{col}{r}"] = (
            f'=IF({col}$3="","",IF(COUNTIFS(\'Записи\'!$B$2:$B${LAST},$B$1,\'Записи\'!$E$2:$E${LAST},{col}$3,'
            f'\'Записи\'!$J$2:$J${LAST},"{CONFIRMED}",\'Записи\'!$C$2:$C${LAST},"<="&$A{r},'
            f'\'Записи\'!$D$2:$D${LAST},">"&$A{r})>0,"зайнято",""))'
        )
    count += 1
view.conditional_formatting.add(f"{doc_cols[0]}{first}:{doc_cols[-1]}{first + count - 1}",
                                FormulaRule(formula=[f'{doc_cols[0]}{first}="зайнято"'], fill=BUSY_FILL))
view.freeze_panes = "B4"

# --- Довідники (reference sheets) ------------------------------------------
clients = add_sheet(
    wb, "Клієнти", ["Прізвище", "Ім'я", "Телефон", "Примітка"],
    [[v[0], v[1], v[2], v[3]] for v in CL.values()], [16, 14, 20, 28])

doctors = add_sheet(wb, "Лікарі", ["Лікар", "Активний"],
                    [["Коваль", YES], ["Шевчук", YES], ["Бондар", YES], ["Лисенко", YES], ["Ткачук", YES]], [20, 12])
dropdown(doctors, ["B"], YES_NO, REF_LAST)

rooms = add_sheet(wb, "Кабінети", ["Кабінет", "Активний"],
                  [["Кабінет 1", YES], ["Кабінет 2", YES], ["Кабінет 3", YES], ["Кабінет Фізіо", YES]], [20, 12])
dropdown(rooms, ["B"], YES_NO, REF_LAST)

procs = add_sheet(
    wb, "Процедури", ["Процедура", "Тривалість, хв", "Ціна, грн", "Активна"],
    [["Масаж", 60, 800, YES], ["Лазерна епіляція", 45, 1200, YES],
     ["Консультація", 30, 500, YES], ["Мезотерапія", 60, 1500, YES],
     ["Первинний огляд", 20, 300, YES], ["Чистка обличчя", 60, 900, YES],
     # fictional physiotherapy room (the assumptions are listed in design.md, "Open Questions")
     ["ЕФ", 20, 250, YES], ["СМТ", 20, 250, YES], ["Міостимуляція", 20, 250, YES],
     ["Магнітотерапія", 20, 250, YES], ["Дарсонваль", 20, 300, YES], ["УЗ", 20, 300, YES]],
    [24, 16, 12, 10])
dropdown(procs, ["D"], YES_NO, REF_LAST)

proc_rooms = add_sheet(
    wb, "Процедури-Кабінети", ["Процедура", "Кабінет"],
    [["Масаж", "Кабінет 1"], ["Масаж", "Кабінет 2"], ["Лазерна епіляція", "Кабінет 3"], ["Мезотерапія", "Кабінет 2"],
     # "any room" procedures: one row with the special room value
     ["Консультація", ANY_ROOM], ["Первинний огляд", ANY_ROOM], ["Чистка обличчя", ANY_ROOM],
     # physiotherapy procedures: only the physiotherapy room
     *[[name, "Кабінет Фізіо"] for name in PHYSIO]],
    [24, 16])
dropdown(proc_rooms, ["A"], ref("Процедури", "A"), REF_LAST)
dropdown(proc_rooms, ["B"], ref("Списки", "A"), REF_LAST)  # "Будь-який" + rooms

skills = add_sheet(
    wb, "Лікарі-Процедури", ["Лікар", "Процедура"],
    [["Коваль", "Масаж"], ["Коваль", "Консультація"], ["Шевчук", "Лазерна епіляція"],
     ["Шевчук", "Консультація"], ["Бондар", "Масаж"], ["Бондар", "Мезотерапія"],
     ["Коваль", "Первинний огляд"], ["Шевчук", "Первинний огляд"],
     ["Шевчук", "Чистка обличчя"], ["Бондар", "Чистка обличчя"],
     *[[doc, name] for doc in ("Лисенко", "Ткачук") for name in PHYSIO]], [16, 24])
dropdown(skills, ["A"], ref("Лікарі", "A"), REF_LAST)
dropdown(skills, ["B"], ref("Процедури", "A"), REF_LAST)

schedule = []
for doc, start, end in [("Коваль", t(9), t(18)), ("Шевчук", t(9), t(18)), ("Бондар", t(12), t(20)),
                        ("Лисенко", t(9), t(17)), ("Ткачук", t(9), t(17))]:
    for day in DAYS[:5]:
        schedule.append([doc, day, start, end])
sched = add_sheet(wb, "Графік роботи", ["Лікар", "День", "Початок", "Кінець"], schedule, [16, 8, 10, 10])
for row in sched.iter_rows(min_row=2, max_row=REF_LAST, min_col=3, max_col=4):
    for c in row:
        c.number_format = "HH:MM"
dropdown(sched, ["A"], ref("Лікарі", "A"), REF_LAST)
dropdown(sched, ["B"], f'"{",".join(DAYS)}"', REF_LAST)

# --- Procedure rules -------------------------------------------------------
# Contract of a rule (design.md, "Rule contract"): a row of "Правила процедур" (number, room or
# "Будь-який", kind, value) plus its rows in "Правила-Процедури" (rule number, procedure or
# "Будь-яка"). All rules that apply to an appointment apply together; none overrides another.
# Rule 1 is the room capacity (kind "Макс. одночасно", procedure "Будь-яка"); a room with no such
# rule hosts one appointment at a time.
RULES = [
    [1, "Кабінет Фізіо", KIND_MAX, 3],
    [2, "Кабінет Фізіо", KIND_MAX, 2],
    [3, "Кабінет Фізіо", KIND_MAX, 1],
    [4, ANY_ROOM, KIND_SPEC, YES],
]
OLD_PROCS = ["Масаж", "Лазерна епіляція", "Консультація", "Мезотерапія", "Первинний огляд", "Чистка обличчя"]
RULE_LINKS = [[1, ANY_PROC], [2, "ЕФ"], [2, "СМТ"], [3, "СМТ"],
              # the older procedures keep tying the doctor up for the whole visit, as before
              *[[4, name] for name in OLD_PROCS + MANUAL],
              ]
rules = add_sheet(wb, "Правила процедур",
                  ["№", "Кабінет", "Правило", "Значення"], RULES, [6, 18, 30, 12])
dropdown(rules, ["B"], ref("Списки", "A"), RULES_LAST)   # "Будь-який" + rooms
dropdown(rules, ["C"], f'"{KIND_MAX},{KIND_SPEC}"', RULES_LAST)
links = add_sheet(wb, "Правила-Процедури", ["№ правила", "Процедура"], RULE_LINKS, [12, 24])
dropdown(links, ["A"], f"='Правила процедур'!$A$2:$A${RULES_LAST}", LINKS_LAST)
dropdown(links, ["B"], ref("Списки", "B"), LINKS_LAST)   # "Будь-яка" + procedures

admins = add_sheet(wb, "Адміни", ["Ім'я", "Telegram id", "Активний"],
                   [[A_, 1000001, YES], [B_, 1000002, YES]], [18, 14, 12])
dropdown(admins, ["C"], YES_NO, REF_LAST)

# --- Списки (helper lists for drop-downs) -----------------------------------
# A drop-down reads one range, and three lists need a value the source sheet must not hold, so
# they are built here by formulas and the data sheets stay data only:
#   A: "Будь-який" + every room            (room drop-downs of "Процедури-Кабінети", "Правила процедур")
#   B: "Будь-яка" + every procedure        (procedure drop-down of "Правила-Процедури")
#   C: client display name                 (client drop-down of "Записи")
# Lists A and B start with the special value, so each copies its source one row lower.
lists = add_sheet(wb, "Списки", ["Кабінети з «Будь-який»", "Процедури з «Будь-яка»", "Клієнти"], [],
                  [28, 28, 50])
lists["E1"] = "Формули, не чіпати"
lists["E1"].font = HEADER_FONT
lists["A2"] = ANY_ROOM
lists["B2"] = ANY_PROC
for r in range(3, REF_LAST + 1):
    lists[f"A{r}"] = f"=IF('Кабінети'!A{r - 1}=\"\",\"\",'Кабінети'!A{r - 1})"
    lists[f"B{r}"] = f"=IF('Процедури'!A{r - 1}=\"\",\"\",'Процедури'!A{r - 1})"
for r in range(2, CLIENTS_LAST + 1):
    lists[f"C{r}"] = (f"=IF('Клієнти'!A{r}=\"\",\"\",'Клієнти'!A{r}&\" \"&'Клієнти'!B{r}"
                      f"&\" · \"&'Клієнти'!C{r})")

add_sheet(wb, "Журнал", ["Час", "Адмін", "Дія", "Деталі"], [], [20, 18, 18, 60])

OUT.parent.mkdir(parents=True, exist_ok=True)
wb.save(OUT)
print(f"Saved {OUT} with sheets: {', '.join(wb.sheetnames)}")
