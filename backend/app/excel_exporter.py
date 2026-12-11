"""Excel (.xlsx) Payment Sheet Exporter matching CPI AGENT sheet layout and formulas."""
import io
from typing import List

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill

from app.models import BookingPassenger, PaymentSheet, SystemSettings


def generate_payment_sheet_excel(
    sheet: PaymentSheet,
    passengers: List[BookingPassenger],
    settings: SystemSettings,
) -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = "AGENT"

    bold = Font(bold=True, size=10)
    header_fill = PatternFill(start_color="0B1F3A", end_color="0B1F3A", fill_type="solid")
    header_font = Font(bold=True, color="FFFFFF", size=9)
    total_fill = PatternFill(start_color="E2E8F0", end_color="E2E8F0", fill_type="solid")

    # Header block matching CPI Excel
    ws["A1"] = "TRAVEL AGENCY:"
    ws["C1"] = sheet.name
    ws["R1"] = "CRUISE DETAILS:"
    ws["S1"] = f"{sheet.sailing_date} {sheet.ship}"
    ws["X1"] = "GSA DISCOUNTS & COMMISSIONS:"

    ws["A2"] = "TELEPHONES:"
    ws["C2"] = sheet.handling_agent_phone
    ws["S2"] = sheet.subtitle
    ws["X2"] = "Comm on cruise:"
    ws["Z2"] = (settings.comm_cruise or 25.0) / 100.0
    ws["AA2"] = "=1-Z2"

    ws["A3"] = "GROUP/VOYAGE #:"
    ws["C3"] = sheet.voyage
    ws["F3"] = "TWID:"
    ws["G3"] = sheet.twid
    ws["R3"] = "PREPARED BY:"
    ws["S3"] = sheet.prepared_by
    ws["X3"] = "Comm of CFW:"
    ws["Z3"] = (settings.comm_cfw or 10.0) / 100.0
    ws["AA3"] = "=1-Z3"

    ws["X4"] = "Comm on air & pckgs:"
    ws["Z4"] = (settings.comm_air or 5.0) / 100.0
    ws["AA4"] = "=1-Z4"

    for cell_ref in ("A1", "A2", "A3", "R1", "R3", "X1", "Z2", "Z3", "Z4", "AA2", "AA3", "AA4"):
        ws[cell_ref].font = bold
    for pct_ref in ("Z2", "Z3", "Z4", "AA2", "AA3", "AA4"):
        ws[pct_ref].number_format = "0%"

    headers = [
        "# PAX", "PASSENGER NAME", "POLAR OPT", "STATE ROOM", "BOOKING NUMBER", "CAT / CAB NO",
        "CRUISE RATE", "PROMO DISC", "FCC", "NEW FARE", "AGT %", "Less AGT", "NET CRUISE",
        "CFW", "TRFS", "PCKGS", "FLIGHT CHOICE", "AIR FEES", "PORT EXPNSES", "NCF", "GOVT TAXES",
        "TOTAL DUE", "DEP (FCD)", "FULL", "BALANCE DUE", "COMM FARE", "TTL RMT TO PC-LA", "GSA REV", "RMT / CABIN", "OBC (INFO)",
    ]
    header_row = 5
    for col_idx, h in enumerate(headers, start=1):
        c = ws.cell(row=header_row, column=col_idx, value=h)
        c.fill = header_fill
        c.font = header_font
        c.alignment = Alignment(horizontal="center", wrap_text=True)

    start_row = 6
    curr_row = start_row
    # Track row indices per booking to emit RMT / CABIN sums
    booking_rows_map: dict[str, list[int]] = {}
    for idx, p in enumerate(passengers, start=1):
        r = curr_row
        booking_rows_map.setdefault(p.booking_code, []).append(r)

        ws.cell(row=r, column=1, value=1)
        ws.cell(row=r, column=2, value=p.full_name)
        ws.cell(row=r, column=3, value=p.polar_opt)
        ws.cell(row=r, column=4, value=p.stateroom_type)
        ws.cell(row=r, column=5, value=p.booking_code)
        ws.cell(row=r, column=6, value=p.stateroom_type)
        ws.cell(row=r, column=7, value=float(p.cruise_rate or 0.0))
        ws.cell(row=r, column=8, value=-float(getattr(p, "promo_discount", 0.0) or 0.0))
        ws.cell(row=r, column=9, value=float(p.fcc_goodwill or 0.0))
        ws.cell(row=r, column=10, value=f"=MAX(0,G{r}+H{r})+I{r}")
        ws.cell(row=r, column=11, value=float(p.agent_comm_pct or 0.0) / 100.0)
        ws.cell(row=r, column=12, value=f"=-J{r}*K{r}")
        ws.cell(row=r, column=13, value=f"=J{r}+L{r}")
        ws.cell(row=r, column=14, value=float(p.cfw or 0.0))
        ws.cell(row=r, column=15, value=float(p.trfs or 0.0))
        ws.cell(row=r, column=16, value=float(p.pckgs or 0.0))
        ws.cell(row=r, column=17, value=float(p.flight_choice or 0.0))
        ws.cell(row=r, column=18, value=float(p.air_fees or 0.0))
        ws.cell(row=r, column=19, value=float(p.port_expenses or 0.0))
        ws.cell(row=r, column=20, value=float(getattr(p, "ncf_amount", 0.0) or 0.0))
        ws.cell(row=r, column=21, value=float(p.govt_taxes or 0.0))
        ws.cell(row=r, column=22, value=f"=SUM(M{r}:U{r})")
        ws.cell(row=r, column=23, value=float(p.dep_fcd or 0.0))
        ws.cell(row=r, column=24, value=float(p.full_paid or 0.0))
        ws.cell(row=r, column=25, value=f"=V{r}+W{r}+X{r}")
        ws.cell(row=r, column=26, value=f"=J{r}")
        ws.cell(row=r, column=27, value=f"=(Z{r}*$AA$2)+(N{r}*$AA$3)+(P{r}*$AA$4)+(O{r}+Q{r}+R{r}+S{r}+T{r}+U{r})")
        ws.cell(row=r, column=28, value=f"=V{r}-AA{r}")
        ws.cell(row=r, column=30, value=float(getattr(p, "onboard_credit", 0.0) or 0.0))

        ws.cell(row=r, column=11).number_format = "0.0%"
        for c_i in list(range(7, 11)) + list(range(12, 29)) + [30]:
            ws.cell(row=r, column=c_i).number_format = "#,##0.00;(#,##0.00);\"-\""
        curr_row += 1

    # Emit RMT / CABIN formula on first row of each booking
    for code, row_indices in booking_rows_map.items():
        first_r = row_indices[0]
        last_r = row_indices[-1]
        c = ws.cell(row=first_r, column=29, value=f"=SUM(AA{first_r}:AA{last_r})")
        c.number_format = "#,##0.00"

    end_row = max(start_row, curr_row - 1)
    tot_row = curr_row
    ws.cell(row=tot_row, column=1, value=f"=SUM(A{start_row}:A{end_row})" if passengers else 0).font = bold
    ws.cell(row=tot_row, column=2, value="TOTAL").font = bold
    for col_i in list(range(7, 11)) + list(range(12, 31)):
        col_letter = ws.cell(row=tot_row, column=col_i).column_letter
        c = ws.cell(row=tot_row, column=col_i, value=f"=SUM({col_letter}{start_row}:{col_letter}{end_row})" if passengers else 0)
        c.font = bold
        c.fill = total_fill
        c.number_format = "#,##0.00;(#,##0.00);\"-\""

    roe_row = tot_row + 1
    ws.cell(row=roe_row, column=26, value="ROE (PHP per USD):").font = bold
    ws.cell(row=roe_row, column=27, value=float(sheet.roe or 55.0)).number_format = "#,##0.00"
    ws.cell(row=roe_row, column=28, value=f"=AB{tot_row}*AA{roe_row}").font = bold
    ws.cell(row=roe_row, column=28).number_format = "\"₱\"#,##0.00"

    for col in ws.columns:
        col_letter = col[0].column_letter
        max_len = max((len(str(cell.value or "")) for cell in col), default=8)
        ws.column_dimensions[col_letter].width = min(max(max_len + 3, 10), 28)

    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return buf.read()
