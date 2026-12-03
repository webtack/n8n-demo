#!/usr/bin/env python3
"""Build the fictional test spreadsheet for the clinic booking bot.

The workbook follows the layout described in docs/decisions/data-storage.md.
Everything an administrator sees is in Ukrainian and human-readable: sheet
names, column headers, "так"/"ні" instead of TRUE/FALSE, statuses as words,
and drop-down lists wherever a value must come from another sheet. Data is
invented (four test doctors, made-up clients, fake Telegram ids). The workbook has
no procedure-rule sheets yet, and "Записи" and "Журнал" start empty.

Upload the result to Google Drive and open it as a Google Sheet.

Usage:
    python3 scripts/make_test_spreadsheet.py [output.xlsx] [--seed-json seed.json]

Requires openpyxl (pip install openpyxl). The default output path is
data/clinic-test-spreadsheet.xlsx (*.xlsx files are git-ignored).

Option --seed-json <path> additionally writes the same fictional dataset as JSON in the
table shapes of the n8n Data Tables that hold the reference data (clients, doctors, rooms,
procedures, procedure_rooms, doctor_procedures, work_schedule, rules, rule_procedures, admins;
see docs/reference-data.md). The workbook is built exactly as without the option, so the
workbook and the tables are filled from the same constants; only the rule tables of the seed
have no counterpart in the workbook. An empty room in procedure_rooms
is the empty string and means "any room". Example:
    python3 scripts/make_test_spreadsheet.py /tmp/test.xlsx --seed-json n8n/seed/reference-data.seed.json
"""
import argparse
import json
from datetime import date, datetime, time
from pathlib import Path

from openpyxl import Workbook
from openpyxl.formatting.rule import FormulaRule
from openpyxl.styles import Font, PatternFill
from openpyxl.worksheet.datavalidation import DataValidation

parser = argparse.ArgumentParser(description="Build the fictional test spreadsheet.")
parser.add_argument("output", nargs="?", default="data/clinic-test-spreadsheet.xlsx", help="workbook path")
parser.add_argument("--seed-json", metavar="PATH", help="also write the reference-data seed for the n8n Data Tables")
ARGS = parser.parse_args()
OUT = Path(ARGS.output)

LAST = 500          # appointments: formulas, validation and formatting cover rows 2..LAST
REF_LAST = 200      # reference sheets: drop-downs read rows 2..REF_LAST
CLIENTS_LAST = 1000

YES, NO = "так", "ні"
# Rule kind and "every room" marker, matched verbatim by n8n/check-appointment.js.
KIND_SPECIALIST, ANY_ROOM = "Потрібен фахівець весь час", "Будь-який"
# Procedures that do NOT keep the doctor busy for the whole appointment (an assumption about the
# fictional data). Every other procedure is linked to the specialist rule of the seed.
PROCEDURES_WITHOUT_SPECIALIST = ("Лімфодренаж",)
CONFIRMED, CANCELLED = "Підтверджено", "Скасовано"
DAYS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Нд"]

HEADER_FONT = Font(bold=True)
HEADER_FILL = PatternFill("solid", fgColor="DDEBF7")
BUSY_FILL = PatternFill("solid", bgColor="F4B084")


def t(h, m=0):
    return time(h, m)


def client_label(last, first, phone):
    """The text shown in the client drop-down; matches the formula in Списки!A."""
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
wb = Workbook()
wb.remove(wb.active)

# --- Про таблицю (readme) --------------------------------------------------
readme = wb.create_sheet("Про таблицю")
# Text of the note sheet. All data in the workbook is invented; an empty room cell in
# "Процедури-Кабінети" means that the procedure may be performed in any room.
for line in [
    "ТЕСТОВА ТАБЛИЦЯ для бота запису до клініки. УСІ ДАНІ ВИГАДАНІ.",
    "",
    "Записи — головний лист: один рядок = один запис. З нього працює бот. Тут можна правити вручну. Зараз лист порожній (лише заголовки).",
    "Журнал — журнал дій адмінів; зараз порожній (лише заголовки).",
    "Розклад дня — лише для перегляду: оберіть дату в клітинці B1, побачите зайняті півгодини по лікарях.",
    "Клієнти — кілька вигаданих клієнтів, серед них двоє тезок з різними телефонами.",
    "Лікарі, Кабінети, Процедури, Процедури-Кабінети, Лікарі-Процедури, Графік роботи, Адміни — довідники; з них беруться значення у випадних списках.",
    "Лист «Списки» складається формулами для випадного списку клієнтів; не чіпайте його, дані вносьте в довідники.",
    "Нового клієнта чи лікаря спочатку додайте у відповідний довідник, потім обирайте його в Записах.",
    "Перевірку запису (чи можна так записати) виконує бот, у таблиці вона не рахується.",
    "",
    "Скасовані записи не блокують час і не перевіряються.",
    "",
    "Кабінети процедури задаються в листі «Процедури-Кабінети»: один рядок = процедура + кабінет.",
    "Порожня клітинка кабінету (Консультація, Первинний огляд, Чистка обличчя) дозволяє процедуру в будь-якому кабінеті. Забута клітинка кабінету теж означає будь-який кабінет.",
    "Процедуру без жодного рядка не можна поставити ні в який кабінет, тому її не можна записати.",
    "",
    "Листів з правилами процедур (місткість кабінету, зайнятість лікаря) у таблиці поки немає. Без них кабінет приймає один запис за раз.",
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
appt_header = ["№", "Дата", "Початок", "Кінець", "Лікар", "Кабінет", "Клієнт", "Процедура",
               "Ціна, грн", "Статус", "Хто створив", "Створено"]
# The appointment sheet starts empty: only the header, formats, drop-downs and validation.
appts = []


ws = add_sheet(wb, "Записи", appt_header, appts, [5, 12, 9, 9, 12, 12, 38, 22, 10, 14, 16, 18])

for row in ws.iter_rows(min_row=2, max_row=LAST):
    row[1].number_format = "YYYY-MM-DD"
    row[2].number_format = "HH:MM"
    row[3].number_format = "HH:MM"
    row[11].number_format = "YYYY-MM-DD HH:MM"

dropdown(ws, ["E"], ref("Лікарі", "A"), LAST)
dropdown(ws, ["F"], ref("Кабінети", "A"), LAST)
dropdown(ws, ["G"], ref("Списки", "A", CLIENTS_LAST), LAST)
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

# All reference data below is invented. Names are the keys that link the sheets.
doctors = add_sheet(wb, "Лікарі", ["Лікар", "Активний"],
                    [[n, YES] for n in ("Коваль", "Шевчук", "Бондар", "Лисенко")], [20, 12])
dropdown(doctors, ["B"], YES_NO, REF_LAST)

rooms = add_sheet(wb, "Кабінети", ["Кабінет", "Активний"],
                  [[n, YES] for n in ("Кабінет 1", "Кабінет 2", "Кабінет 3")], [20, 12])
dropdown(rooms, ["B"], YES_NO, REF_LAST)

# Procedure, default duration in minutes, price in UAH.
PROCEDURES = [
    ("Консультація", 30, 500), ("Первинний огляд", 20, 300), ("Масаж", 60, 800),
    ("Масаж спини", 30, 500), ("Лімфодренаж", 60, 900), ("Лазерна епіляція", 45, 1200),
    ("Мезотерапія", 60, 1500), ("Біоревіталізація", 45, 2000), ("Чистка обличчя", 60, 900),
    ("Пілінг", 45, 1000),
]
procs = add_sheet(wb, "Процедури", ["Процедура", "Тривалість, хв", "Ціна, грн", "Активна"],
                  [[n, m, price, YES] for n, m, price in PROCEDURES], [24, 16, 12, 10])
dropdown(procs, ["D"], YES_NO, REF_LAST)

# One row per procedure and room. An EMPTY room cell means "any room"; a procedure with no row
# at all cannot be booked anywhere.
PROCEDURE_ROOMS = [
    ("Консультація", None), ("Первинний огляд", None), ("Чистка обличчя", None),
    *[(n, r) for n in ("Масаж", "Масаж спини", "Лімфодренаж") for r in ("Кабінет 1", "Кабінет 2")],
    ("Лазерна епіляція", "Кабінет 3"), ("Пілінг", "Кабінет 3"),
    ("Мезотерапія", "Кабінет 2"), ("Біоревіталізація", "Кабінет 2"),
]
proc_rooms = add_sheet(wb, "Процедури-Кабінети", ["Процедура", "Кабінет"],
                       [list(row) for row in PROCEDURE_ROOMS], [24, 16])
dropdown(proc_rooms, ["A"], ref("Процедури", "A"), REF_LAST)
dropdown(proc_rooms, ["B"], ref("Кабінети", "A"), REF_LAST)  # rooms only; the cell may stay empty (= any room)

# Which doctor performs which procedure (one row per pair).
SKILLS = {
    "Коваль": ["Консультація", "Первинний огляд", "Масаж", "Масаж спини", "Лімфодренаж"],
    "Шевчук": ["Консультація", "Первинний огляд", "Лазерна епіляція", "Чистка обличчя", "Пілінг"],
    "Бондар": ["Масаж", "Мезотерапія", "Біоревіталізація", "Чистка обличчя", "Пілінг"],
    "Лисенко": ["Консультація", "Первинний огляд", "Мезотерапія", "Біоревіталізація"],
}
skills = add_sheet(wb, "Лікарі-Процедури", ["Лікар", "Процедура"],
                   [[doc, name] for doc, names in SKILLS.items() for name in names], [16, 24])
dropdown(skills, ["A"], ref("Лікарі", "A"), REF_LAST)
dropdown(skills, ["B"], ref("Процедури", "A"), REF_LAST)

# Working hours: (doctor, days, start, end). Лисенко is part-time (Пн, Ср, Пт) so the weekday check has a real case.
HOURS = [
    ("Коваль", DAYS[:5], t(9), t(18)), ("Шевчук", DAYS[:5], t(9), t(18)),
    ("Бондар", DAYS[:5], t(12), t(20)), ("Лисенко", ["Пн", "Ср", "Пт"], t(10), t(16)),
]
schedule = [[doc, day, start, end] for doc, days, start, end in HOURS for day in days]
sched = add_sheet(wb, "Графік роботи", ["Лікар", "День", "Початок", "Кінець"], schedule, [16, 8, 10, 10])
for row in sched.iter_rows(min_row=2, max_row=REF_LAST, min_col=3, max_col=4):
    for c in row:
        c.number_format = "HH:MM"
dropdown(sched, ["A"], ref("Лікарі", "A"), REF_LAST)
dropdown(sched, ["B"], f'"{",".join(DAYS)}"', REF_LAST)

admins = add_sheet(wb, "Адміни", ["Ім'я", "Telegram id", "Активний"],
                   [[A_, 1000001, YES], [B_, 1000002, YES]], [18, 14, 12])
dropdown(admins, ["C"], YES_NO, REF_LAST)

# --- Списки (helper list for a drop-down) ----------------------------------
# A drop-down reads one range, and the client display name is built from three columns of
# "Клієнти", so it is composed here by formulas (the data sheet stays data only):
#   A: client display name "Прізвище Ім'я · Телефон"   (client drop-down of "Записи")
lists = add_sheet(wb, "Списки", ["Клієнти"], [], [50, 4, 24])
lists["C1"] = "Формули, не чіпати"
lists["C1"].font = HEADER_FONT
for r in range(2, CLIENTS_LAST + 1):
    lists[f"A{r}"] = (f"=IF('Клієнти'!A{r}=\"\",\"\",'Клієнти'!A{r}&\" \"&'Клієнти'!B{r}"
                      f"&\" · \"&'Клієнти'!C{r})")

add_sheet(wb, "Журнал", ["Час", "Адмін", "Дія", "Деталі"], [], [20, 18, 18, 60])

OUT.parent.mkdir(parents=True, exist_ok=True)
wb.save(OUT)
print(f"Saved {OUT} with sheets: {', '.join(wb.sheetnames)}")


def hhmm(value):
    """A datetime.time as the text "HH:MM" used by the work_schedule table."""
    return value.strftime("%H:%M")


def seed_tables():
    """The fictional dataset in the shapes of the reference-data Data Tables (see docs/reference-data.md).

    Built from the same constants as the workbook above, except the rule tables: the workbook has no
    rule sheets, while the seed holds one specialist rule for every room, linked to every procedure
    not listed in PROCEDURES_WITHOUT_SPECIALIST, so a doctor cannot have two such appointments at
    once. There are no capacity rules. An empty room in procedure_rooms is "" (any room).
    """
    return {
        "clients": [{"last_name": v[0], "first_name": v[1], "phone": v[2], "note": v[3], "active": True}
                    for v in CL.values()],
        "doctors": [{"name": n, "aliases": "", "active": True} for n in SKILLS],
        "rooms": [{"name": n, "active": True} for n in ("Кабінет 1", "Кабінет 2", "Кабінет 3")],
        "procedures": [{"name": n, "duration_min": m, "price": price, "active": True} for n, m, price in PROCEDURES],
        "procedure_rooms": [{"procedure": p, "room": r or ""} for p, r in PROCEDURE_ROOMS],
        "doctor_procedures": [{"doctor": d, "procedure": n} for d, names in SKILLS.items() for n in names],
        "work_schedule": [{"doctor": d, "day": day, "start": hhmm(start), "end": hhmm(end)}
                          for d, days, start, end in HOURS for day in days],
        "rules": [{"rule_id": 1, "room": ANY_ROOM, "kind": KIND_SPECIALIST, "value": YES}],
        "rule_procedures": [{"rule_id": 1, "procedure": n} for n, _, _ in PROCEDURES
                            if n not in PROCEDURES_WITHOUT_SPECIALIST],
        "admins": [{"name": A_, "telegram_id": 1000001, "active": True},
                   {"name": B_, "telegram_id": 1000002, "active": True}],
    }


if ARGS.seed_json:
    seed_path = Path(ARGS.seed_json)
    seed_path.parent.mkdir(parents=True, exist_ok=True)
    seed_path.write_text(json.dumps(seed_tables(), ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Saved seed {seed_path}")
