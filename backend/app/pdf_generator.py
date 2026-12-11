"""CPI-Branded 2-Page Confirmation PDF (Agent Copy & Passenger Copy) & Payment Sheet PDF Generator."""
import io
import json
from typing import Dict, List, Optional

from reportlab.lib import colors
from reportlab.lib.pagesizes import LETTER, landscape
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from app.models import Booking, BookingPassenger, PaymentRequest, PaymentSheet, SheetPrincessPayment, SystemSettings


NAVY = colors.HexColor("#0B1F3A")
SKY = colors.HexColor("#0284C7")
RED_BADGE = colors.HexColor("#DC2626")
LIGHT_BG = colors.HexColor("#F4F7FB")
WARN_BG = colors.HexColor("#FEF2F2")
BORDER = colors.HexColor("#CBD5E1")
AMBER = colors.HexColor("#D97706")

DEFAULT_BANKS = [
    {"bank": "BPI", "branch": "Salcedo Tordesillas", "account_name": "CRUISE PROFESSIONALS, INC", "account_number": "0364-0106-05", "currency": "USD / PHP"},
    {"bank": "BDO", "branch": "La Fuerza Branch", "account_name": "CRUISE PROFESSIONALS, INC", "account_number": "1048-8004-9231", "currency": "USD / PHP"},
]


def _build_pdf_header(badge_text: str, styles, title_style) -> Table:
    badge_style = ParagraphStyle(
        "RedBadge",
        parent=styles["Normal"],
        alignment=1,
        fontSize=9.5,
        textColor=colors.white,
        fontName="Helvetica-Bold",
    )
    badge_tbl = Table([[Paragraph(badge_text, badge_style)]], colWidths=[2.5 * inch])
    badge_tbl.setStyle(
        TableStyle([
            ("BACKGROUND", (0, 0), (-1, -1), RED_BADGE),
            ("TOPPADDING", (0, 0), (-1, -1), 5),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ("LEFTPADDING", (0, 0), (-1, -1), 8),
            ("RIGHTPADDING", (0, 0), (-1, -1), 8),
        ])
    )
    right_cell = [
        badge_tbl,
        Spacer(1, 3),
        Paragraph(
            "<b>BOOKING CONFIRMATION</b>",
            ParagraphStyle("RSub", parent=styles["Normal"], alignment=2, fontSize=8.5, textColor=NAVY),
        ),
    ]
    header_data = [
        [
            Paragraph(
                "<b>CRUISE PROFESSIONALS, INC (CPI)</b><br/>"
                "<font size='8' color='#475569'>General Sales Agent — Princess Cruises PH · Makati City, Philippines</font>",
                title_style,
            ),
            right_cell,
        ]
    ]
    header_tbl = Table(header_data, colWidths=[4.9 * inch, 2.7 * inch])
    header_tbl.setStyle(
        TableStyle([
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("ALIGN", (1, 0), (1, 0), "RIGHT"),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
            ("LINEBELOW", (0, 0), (-1, 0), 1.5, NAVY),
        ])
    )
    return header_tbl


def generate_confirmation_pdf(
    bookings: List[Booking],
    passengers_by_booking: dict[str, List[BookingPassenger]],
    settings: SystemSettings,
    copy_type: str = "passenger",  # "passenger" or "agent"
    sheets_by_id: Optional[Dict[str, PaymentSheet]] = None,
) -> bytes:
    """Generate 2-page CPI-branded Agent Copy (with commission) or Passenger Copy (retail fare, hiding commission)."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=LETTER,
        leftMargin=0.45 * inch,
        rightMargin=0.45 * inch,
        topMargin=0.4 * inch,
        bottomMargin=0.4 * inch,
    )
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "CpiTitle", parent=styles["Heading1"], fontSize=14, textColor=NAVY, spaceAfter=2
    )
    sec_style = ParagraphStyle(
        "CpiSec", parent=styles["Heading3"], fontSize=9.5, textColor=NAVY, spaceBefore=8, spaceAfter=4
    )
    small_style = ParagraphStyle("CpiSmall", parent=styles["Normal"], fontSize=7.8, leading=10.5)
    warn_style = ParagraphStyle("CpiWarn", parent=styles["Normal"], fontSize=8, leading=11, textColor=RED_BADGE)

    story = []
    codes_tag = ", ".join(b.code for b in bookings)
    badge_label = "AGENT COPY" if copy_type == "agent" else f"PASSENGER COPY - {codes_tag}"

    # ==================== PAGE 1 ====================
    story.append(_build_pdf_header(badge_label, styles, title_style))
    story.append(Spacer(1, 8))

    primary_sheet: Optional[PaymentSheet] = None
    if sheets_by_id and bookings:
        primary_sheet = sheets_by_id.get(bookings[0].sheet_id)

    for idx, b in enumerate(bookings):
        if idx > 0:
            story.append(Spacer(1, 10))
        sheet_obj = (sheets_by_id or {}).get(b.sheet_id)
        pax_rows = passengers_by_booking.get(b.code, [])
        handling = b.handling_agent or b.sheet_name
        summary_data = [
            ["Booking Code:", b.code, "Voyage / Ship:", f"{b.voyage} · {b.ship}"],
            ["Travel Agency / Sheet:", handling, "Sailing Date:", b.sailing],
            ["Cabin / Stateroom Type:", f"{b.cabin} ({b.stateroom_type or 'Standard'})", "Full Payment Due:", b.due_date],
            ["Promo Code:", b.promo_code or "Standard", "Status:", b.status],
        ]
        s_tbl = Table(summary_data, colWidths=[1.45 * inch, 2.35 * inch, 1.3 * inch, 2.5 * inch])
        s_tbl.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (0, -1), LIGHT_BG),
                    ("BACKGROUND", (2, 0), (2, -1), LIGHT_BG),
                    ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                    ("FONTNAME", (2, 0), (2, -1), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, -1), 7.8),
                    ("BOX", (0, 0), (-1, -1), 0.6, BORDER),
                    ("INNERGRID", (0, 0), (-1, -1), 0.4, BORDER),
                    ("PADDING", (0, 0), (-1, -1), 4),
                ]
            )
        )
        story.append(s_tbl)
        story.append(Paragraph(f"Passengers &amp; Pricing ({b.code})", sec_style))

        if copy_type == "agent":
            headers = ["Passenger", "Cruise Rate", "Promo/FCC", "Less AGT %", "Net Cruise", "Port/NCF", "Taxes", "Total Due", "Paid", "Balance", "OBC (Info)"]
            col_w = [1.45 * inch, 0.58 * inch, 0.56 * inch, 0.65 * inch, 0.62 * inch, 0.56 * inch, 0.52 * inch, 0.64 * inch, 0.56 * inch, 0.64 * inch, 0.56 * inch]
        else:
            headers = ["Passenger", "Cruise Rate", "Promo Disc.", "CFW/Add-ons", "Port/NCF", "Taxes", "Total Due", "Paid", "Balance", "OBC (Info)"]
            col_w = [1.65 * inch, 0.72 * inch, 0.62 * inch, 0.72 * inch, 0.65 * inch, 0.60 * inch, 0.72 * inch, 0.62 * inch, 0.68 * inch, 0.62 * inch]

        rows_data = [headers]
        for p in pax_rows:
            paid_p = abs(p.dep_fcd + p.full_paid)
            addons = p.cfw + p.trfs + p.pckgs + p.flight_choice + p.air_fees + float(getattr(p, "special_services", 0.0) or 0.0)
            promo_disc = float(getattr(p, "promo_discount", 0.0) or 0.0)
            obc_p = float(getattr(p, "onboard_credit", 0.0) or 0.0)
            port_plus_ncf = float(p.port_expenses or 0.0) + float(getattr(p, "ncf_amount", 0.0) or 0.0)
            if copy_type == "agent":
                adj_i = p.fcc_goodwill - promo_disc
                rows_data.append(
                    [
                        Paragraph(p.full_name, small_style),
                        f"${p.cruise_rate:,.2f}",
                        f"${adj_i:,.2f}" if adj_i else "-",
                        f"{p.agent_comm_pct}% (${abs(p.less_agt):,.2f})",
                        f"${p.net_cruise:,.2f}",
                        f"${port_plus_ncf:,.2f}",
                        f"${p.govt_taxes:,.2f}",
                        f"${p.total_due:,.2f}",
                        f"${paid_p:,.2f}",
                        f"${p.balance_due:,.2f}",
                        f"${obc_p:,.2f}" if obc_p else "-",
                    ]
                )
            else:
                # Full retail fare without agent commission deduction
                gross_cruise = max(0.0, round(p.cruise_rate - promo_disc, 2))
                gross_total = round(gross_cruise + p.fcc_goodwill + addons + port_plus_ncf + p.govt_taxes, 2)
                gross_bal = round(gross_total - paid_p, 2)
                rows_data.append(
                    [
                        Paragraph(p.full_name, small_style),
                        f"${p.cruise_rate:,.2f}",
                        f"-${promo_disc:,.2f}" if promo_disc else "-",
                        f"${addons:,.2f}",
                        f"${port_plus_ncf:,.2f}",
                        f"${p.govt_taxes:,.2f}",
                        f"${gross_total:,.2f}",
                        f"${paid_p:,.2f}",
                        f"${gross_bal:,.2f}",
                        f"${obc_p:,.2f}" if obc_p else "-",
                    ]
                )

        p_tbl = Table(rows_data, colWidths=col_w)
        p_tbl.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), NAVY),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, -1), 7.2),
                    ("ALIGN", (1, 1), (-1, -1), "RIGHT"),
                    ("BOX", (0, 0), (-1, -1), 0.6, BORDER),
                    ("INNERGRID", (0, 0), (-1, -1), 0.4, BORDER),
                    ("PADDING", (0, 0), (-1, -1), 3.5),
                ]
            )
        )
        story.append(p_tbl)
        total_obc = sum(float(getattr(p, "onboard_credit", 0.0) or 0.0) for p in pax_rows)
        if copy_type == "agent" and pax_rows:
            rmt_cabin = sum(p.ttl_rmt_to_pcla for p in pax_rows)
            gsa_cabin = sum(p.gsa_rev for p in pax_rows)
            comm_fare_cabin = sum(p.comm_fare for p in pax_rows)
            sheet_roe = float(sheet_obj.roe if sheet_obj else settings.roe or 55.0)
            story.append(
                Paragraph(
                    f"<b>Agent Totals ({b.code}):</b> COMM FARE ${comm_fare_cabin:,.2f} &nbsp;|&nbsp; "
                    f"RMT / CABIN (TTL RMT TO PC-LA) ${rmt_cabin:,.2f} &nbsp;|&nbsp; "
                    f"GSA REV ${gsa_cabin:,.2f} (₱{gsa_cabin * sheet_roe:,.2f} @ {sheet_roe}) &nbsp;|&nbsp; "
                    f"Less AGT: {b.agent_comm_pct}% &nbsp;|&nbsp; Onboard Credit (Info Only): ${total_obc:,.2f}",
                    small_style,
                )
            )
        elif pax_rows and total_obc > 0:
            story.append(
                Paragraph(
                    f"<b>Onboard Credit ({b.code}, Informational Only — not included in Total Due):</b> ${total_obc:,.2f}",
                    small_style,
                )
            )

    # Dining, Payment Deadlines, Deadline Warning & Promo Conditions on Page 1
    story.append(Spacer(1, 8))
    story.append(Paragraph("Dining, Payment Deadlines &amp; Promo Conditions", sec_style))
    story.append(Paragraph(f"<b>Dining Selection:</b> {settings.dining_text}", small_style))
    due_summary = ", ".join(f"{b.code}: {b.due_date} ({b.due_note or b.status})" for b in bookings)
    story.append(Paragraph(f"<b>Deposit &amp; Full Payment Deadlines:</b> {due_summary}", small_style))

    warn_tbl = Table(
        [[Paragraph(
            "<b>PAYMENT DEADLINE WARNING:</b> Unpaid balances after the Full Payment Due date are subject to automatic stateroom cancellation and Princess Cruises cancellation fees (see Page 2 schedule).",
            warn_style,
        )]],
        colWidths=[7.6 * inch],
    )
    warn_tbl.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), WARN_BG), ("BOX", (0, 0), (-1, -1), 0.7, RED_BADGE), ("PADDING", (0, 0), (-1, -1), 5)]))
    story.append(Spacer(1, 4))
    story.append(warn_tbl)
    story.append(Spacer(1, 4))

    for b in bookings:
        if b.promo_terms:
            story.append(Paragraph(f"<b>{b.code} Promo Terms ({b.promo_code or 'Promo'}):</b> {b.promo_terms}", small_style))
    if settings.promo_conditions:
        story.append(Paragraph(f"<b>Promo Conditions:</b> {settings.promo_conditions.replace(chr(10), '<br/>')}", small_style))
    if settings.important_notes:
        story.append(Paragraph(f"<b>Important Notes:</b> {settings.important_notes.replace(chr(10), '<br/>')}", small_style))

    # ==================== PAGE 2: CANCELLATION SCHEDULE & BANK ACCOUNTS ====================
    story.append(PageBreak())
    story.append(_build_pdf_header(badge_label, styles, title_style))
    story.append(Spacer(1, 10))

    # Cancellation Schedule (prefer sheet schedule, fallback to booking)
    canc = []
    if primary_sheet and primary_sheet.cancellation_schedule_json:
        try:
            canc = json.loads(primary_sheet.cancellation_schedule_json)
        except Exception:
            canc = []
    if not canc and bookings:
        try:
            canc = json.loads(bookings[0].cancellations_json or "[]")
        except Exception:
            canc = []

    story.append(Paragraph("Cancellation Schedule (This Sheet)", sec_style))
    if canc:
        c_rows = [["Days Prior to Sailing / Date", "Cancellation Fee"]] + [
            [c.get("days", c.get("date", "")), c.get("fee", "")] for c in canc
        ]
    else:
        c_rows = [["Days Prior to Sailing", "Cancellation Fee"], ["Standard Princess Schedule", "Per Cruise Confirmation Terms"]]
    c_tbl = Table(c_rows, colWidths=[3.4 * inch, 4.2 * inch])
    c_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), NAVY),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("BOX", (0, 0), (-1, -1), 0.6, BORDER),
                ("INNERGRID", (0, 0), (-1, -1), 0.4, BORDER),
                ("PADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    story.append(c_tbl)
    story.append(Spacer(1, 14))

    # Bank Accounts (from sheet's bank_accounts_json)
    banks = []
    if primary_sheet and primary_sheet.bank_accounts_json:
        try:
            banks = json.loads(primary_sheet.bank_accounts_json)
        except Exception:
            banks = []
    if not banks:
        banks = DEFAULT_BANKS

    story.append(Paragraph("Authorized CPI Bank Accounts (Payment Instructions)", sec_style))
    b_rows = [["Bank", "Branch", "Account Name", "Account Number", "Currency"]] + [
        [
            bk.get("bank", ""),
            bk.get("branch", ""),
            bk.get("account_name", "CRUISE PROFESSIONALS, INC"),
            bk.get("account_number", ""),
            bk.get("currency", "USD / PHP"),
        ]
        for bk in banks
    ]
    b_tbl = Table(b_rows, colWidths=[0.9 * inch, 1.7 * inch, 2.3 * inch, 1.6 * inch, 1.1 * inch])
    b_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), NAVY),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("BOX", (0, 0), (-1, -1), 0.6, BORDER),
                ("INNERGRID", (0, 0), (-1, -1), 0.4, BORDER),
                ("PADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    story.append(b_tbl)

    if settings.fixed_notes:
        story.append(Spacer(1, 10))
        story.append(Paragraph(f"<b>General Conditions:</b><br/>{settings.fixed_notes.replace(chr(10), '<br/>')}", small_style))

    doc.build(story)
    buf.seek(0)
    return buf.read()


def generate_payslip_pdf(payslip) -> bytes:
    """Generate printable CPI Makati City Philippines Semi-Monthly Payslip PDF."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=LETTER,
        leftMargin=0.6 * inch,
        rightMargin=0.6 * inch,
        topMargin=0.5 * inch,
        bottomMargin=0.5 * inch,
    )
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle("PsTitle", parent=styles["Heading1"], fontSize=14, textColor=NAVY, spaceAfter=2)
    sub_style = ParagraphStyle("PsSub", parent=styles["Normal"], fontSize=8.5, textColor=colors.HexColor("#475569"))
    sec_style = ParagraphStyle("PsSec", parent=styles["Heading3"], fontSize=10, textColor=NAVY, spaceBefore=10, spaceAfter=4)

    story = []
    badge_tbl = Table(
        [[
            Paragraph(
                "<b>CRUISE PROFESSIONALS, INC (CPI)</b><br/>"
                "<font size='8' color='#475569'>General Sales Agent — Princess Cruises PH · Makati City, Metro Manila, Philippines</font>",
                title_style,
            ),
            Paragraph(
                f"<b>SEMI-MONTHLY PAYSLIP</b><br/><font size='8'>{payslip.month_name} {payslip.year} · Cutoff #{payslip.cutoff_number}</font>",
                ParagraphStyle("PsBadge", parent=styles["Normal"], fontSize=9.5, textColor=colors.white, alignment=2),
            ),
        ]],
        colWidths=[4.9 * inch, 2.4 * inch],
    )
    badge_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (1, 0), (1, 0), NAVY),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("LINEBELOW", (0, 0), (-1, -1), 1.5, NAVY),
                ("PADDING", (0, 0), (-1, -1), 8),
            ]
        )
    )
    story.append(badge_tbl)
    story.append(Spacer(1, 10))

    info_tbl = Table(
        [
            ["Employee Name:", payslip.emp_name, "Employee ID:", payslip.emp_id],
            ["Position:", payslip.position or "Staff", "Department:", payslip.dept or "Operations"],
            ["Cutoff Period:", payslip.cutoff_label, "Pay Date:", payslip.pay_date],
            ["Payroll Status:", payslip.status, "Payslip Ref:", payslip.id],
        ],
        colWidths=[1.25 * inch, 2.55 * inch, 1.15 * inch, 2.35 * inch],
    )
    info_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (0, -1), LIGHT_BG),
                ("BACKGROUND", (2, 0), (2, -1), LIGHT_BG),
                ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                ("FONTNAME", (2, 0), (2, -1), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                ("BOX", (0, 0), (-1, -1), 0.6, BORDER),
                ("INNERGRID", (0, 0), (-1, -1), 0.4, BORDER),
                ("PADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    story.append(info_tbl)
    story.append(Paragraph("Earnings &amp; Statutory Deductions (PHP)", sec_style))

    gross = round(float(payslip.basic_salary_php) + float(payslip.overtime_allowances_php), 2)
    tot_ded = round(
        float(payslip.sss_php) + float(payslip.philhealth_php) + float(payslip.pagibig_php) + float(payslip.withholding_tax_php),
        2,
    )
    pay_rows = [
        ["EARNINGS", "AMOUNT (PHP)", "STATUTORY DEDUCTIONS (PH)", "AMOUNT (PHP)"],
        ["Semi-Monthly Basic Salary", f"PHP {payslip.basic_salary_php:,.2f}", "SSS Contribution", f"PHP {payslip.sss_php:,.2f}"],
        ["Overtime & Allowances", f"PHP {payslip.overtime_allowances_php:,.2f}", "PhilHealth Contribution", f"PHP {payslip.philhealth_php:,.2f}"],
        ["", "", "Pag-IBIG (HDMF) Contribution", f"PHP {payslip.pagibig_php:,.2f}"],
        ["", "", "Withholding Tax (BIR)", f"PHP {payslip.withholding_tax_php:,.2f}"],
        ["GROSS PAY", f"PHP {gross:,.2f}", "TOTAL DEDUCTIONS", f"PHP {tot_ded:,.2f}"],
    ]
    pay_tbl = Table(pay_rows, colWidths=[2.15 * inch, 1.45 * inch, 2.25 * inch, 1.45 * inch])
    pay_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), NAVY),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("BACKGROUND", (0, -1), (-1, -1), LIGHT_BG),
                ("FONTNAME", (0, -1), (-1, -1), "Helvetica-Bold"),
                ("ALIGN", (1, 1), (1, -1), "RIGHT"),
                ("ALIGN", (3, 1), (3, -1), "RIGHT"),
                ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                ("BOX", (0, 0), (-1, -1), 0.6, BORDER),
                ("INNERGRID", (0, 0), (-1, -1), 0.4, BORDER),
                ("PADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    story.append(pay_tbl)
    story.append(Spacer(1, 10))

    net_tbl = Table(
        [[
            Paragraph("<b>NET TAKE-HOME PAY (SEMI-MONTHLY CUTOFF)</b>", ParagraphStyle("NetL", parent=styles["Normal"], fontSize=10, textColor=NAVY)),
            Paragraph(f"<b>PHP {payslip.net_pay_php:,.2f}</b>", ParagraphStyle("NetV", parent=styles["Normal"], fontSize=12, textColor=colors.HexColor("#047857"), alignment=2)),
        ]],
        colWidths=[4.5 * inch, 2.8 * inch],
    )
    net_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#ECFDF5")),
                ("BOX", (0, 0), (-1, -1), 1.0, colors.HexColor("#10B981")),
                ("PADDING", (0, 0), (-1, -1), 8),
            ]
        )
    )
    story.append(net_tbl)
    story.append(Spacer(1, 10))
    story.append(
        Paragraph(
            "This is a computer-generated CPI Philippines semi-monthly payroll statement (1st–15th and 16th–End of Month cutoffs). Confidential — employee eyes only.",
            sub_style,
        )
    )
    doc.build(story)
    buf.seek(0)
    return buf.read()


def generate_payment_sheet_pdf(
    sheet: PaymentSheet,
    passengers: List[BookingPassenger],
    payment_requests: List[PaymentRequest],
    princess_payments: List[SheetPrincessPayment],
    settings: SystemSettings,
) -> bytes:
    """Generate landscape CPI Passenger Booking & Payment Sheet PDF matching Excel AGENT tab."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=landscape(LETTER),
        leftMargin=0.35 * inch,
        rightMargin=0.35 * inch,
        topMargin=0.35 * inch,
        bottomMargin=0.35 * inch,
    )
    styles = getSampleStyleSheet()
    small = ParagraphStyle("PSmall", parent=styles["Normal"], fontSize=7, leading=9)
    bold = ParagraphStyle("PBold", parent=styles["Normal"], fontSize=8.5, textColor=NAVY)

    story = [
        Paragraph(
            f"<b>CRUISE PROFESSIONALS, INC — PASSENGER BOOKING &amp; PAYMENT SHEET</b> &nbsp;&nbsp;|&nbsp;&nbsp; "
            f"Sheet: <b>{sheet.name}</b> &nbsp;&nbsp;|&nbsp;&nbsp; Voyage: <b>{sheet.voyage} ({sheet.ship})</b> &nbsp;&nbsp;|&nbsp;&nbsp; "
            f"Sailing: <b>{sheet.sailing_date}</b>",
            bold,
        ),
        Spacer(1, 6),
    ]

    headers = [
        "Booking", "Passenger", "Cruise Rate", "FCC", "Less AGT", "Net Cruise",
        "CFW/Add", "Port/NCF", "Taxes", "Total Due", "DEP/FULL", "Balance Due",
        "Comm Fare", "TTL RMT", "GSA REV"
    ]
    rows = [headers]
    for p in passengers:
        addons = p.cfw + p.trfs + p.pckgs + p.flight_choice + p.air_fees + float(getattr(p, "special_services", 0.0) or 0.0)
        paid_p = p.dep_fcd + p.full_paid
        rows.append([
            p.booking_code,
            Paragraph(p.full_name, small),
            f"{p.cruise_rate:,.2f}",
            f"{p.fcc_goodwill:,.2f}",
            f"({abs(p.less_agt):,.2f})",
            f"{p.net_cruise:,.2f}",
            f"{addons:,.2f}",
            f"{p.port_expenses:,.2f}",
            f"{p.govt_taxes:,.2f}",
            f"{p.total_due:,.2f}",
            f"({abs(paid_p):,.2f})" if paid_p else "-",
            f"{p.balance_due:,.2f}",
            f"{p.comm_fare:,.2f}",
            f"{p.ttl_rmt_to_pcla:,.2f}",
            f"{p.gsa_rev:,.2f}",
        ])

    rows.append([
        "TOTAL", f"{len(passengers)} Pax",
        f"{sum(p.cruise_rate for p in passengers):,.2f}",
        f"{sum(p.fcc_goodwill for p in passengers):,.2f}",
        f"({abs(sum(p.less_agt for p in passengers)):,.2f})",
        f"{sum(p.net_cruise for p in passengers):,.2f}",
        f"{sum(p.cfw+p.trfs+p.pckgs+p.flight_choice+p.air_fees+float(getattr(p, 'special_services', 0.0) or 0.0) for p in passengers):,.2f}",
        f"{sum(p.port_expenses for p in passengers):,.2f}",
        f"{sum(p.govt_taxes for p in passengers):,.2f}",
        f"{sheet.total_due:,.2f}",
        f"({sheet.paid:,.2f})",
        f"{sheet.balance:,.2f}",
        f"{sheet.comm_fare_total:,.2f}",
        f"{sheet.ttl_rmt_to_pcla:,.2f}",
        f"{sheet.gsa_rev_usd:,.2f}",
    ])

    col_w = [0.62*inch, 1.55*inch, 0.65*inch, 0.5*inch, 0.62*inch, 0.68*inch, 0.6*inch, 0.6*inch, 0.55*inch, 0.68*inch, 0.68*inch, 0.72*inch, 0.65*inch, 0.65*inch, 0.65*inch]
    tbl = Table(rows, colWidths=col_w)
    tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), NAVY),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("BACKGROUND", (0, -1), (-1, -1), LIGHT_BG),
                ("FONTNAME", (0, -1), (-1, -1), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 6.8),
                ("ALIGN", (2, 1), (-1, -1), "RIGHT"),
                ("BOX", (0, 0), (-1, -1), 0.6, BORDER),
                ("INNERGRID", (0, 0), (-1, -1), 0.35, BORDER),
                ("PADDING", (0, 0), (-1, -1), 3),
            ]
        )
    )
    story.append(tbl)
    story.append(Spacer(1, 8))
    story.append(
        Paragraph(
            f"<b>ROE:</b> ₱{sheet.roe:,.2f} / $1 &nbsp;|&nbsp; "
            f"<b>GSA REV (PHP):</b> ₱{sheet.gsa_rev_usd * sheet.roe:,.2f} &nbsp;|&nbsp; "
            f"<b>Full Payment Due:</b> {sheet.full_payment_due} &nbsp;|&nbsp; "
            f"<b>Posted CPI Payments:</b> {len([r for r in payment_requests if r.status == 'Completed'])} &nbsp;|&nbsp; "
            f"<b>Princess Ledger Entries:</b> {len(princess_payments)}",
            small,
        )
    )

    doc.build(story)
    buf.seek(0)
    return buf.read()


def generate_payslip_pdf(payslip) -> bytes:
    """Generate printable CPI Makati City Philippines Semi-Monthly Payslip PDF."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=LETTER,
        leftMargin=0.6 * inch,
        rightMargin=0.6 * inch,
        topMargin=0.5 * inch,
        bottomMargin=0.5 * inch,
    )
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle("PsTitle", parent=styles["Heading1"], fontSize=14, textColor=NAVY, spaceAfter=2)
    sub_style = ParagraphStyle("PsSub", parent=styles["Normal"], fontSize=8.5, textColor=colors.HexColor("#475569"))
    sec_style = ParagraphStyle("PsSec", parent=styles["Heading3"], fontSize=10, textColor=NAVY, spaceBefore=10, spaceAfter=4)

    story = []
    badge_tbl = Table(
        [[
            Paragraph(
                "<b>CRUISE PROFESSIONALS, INC (CPI)</b><br/>"
                "<font size='8' color='#475569'>General Sales Agent — Princess Cruises PH · Makati City, Metro Manila, Philippines</font>",
                title_style,
            ),
            Paragraph(
                f"<b>SEMI-MONTHLY PAYSLIP</b><br/><font size='8'>{payslip.month_name} {payslip.year} · Cutoff #{payslip.cutoff_number}</font>",
                ParagraphStyle("PsBadge", parent=styles["Normal"], fontSize=9.5, textColor=colors.white, alignment=2),
            ),
        ]],
        colWidths=[4.9 * inch, 2.4 * inch],
    )
    badge_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (1, 0), (1, 0), NAVY),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("LINEBELOW", (0, 0), (-1, -1), 1.5, NAVY),
                ("PADDING", (0, 0), (-1, -1), 8),
            ]
        )
    )
    story.append(badge_tbl)
    story.append(Spacer(1, 10))

    info_tbl = Table(
        [
            ["Employee Name:", payslip.emp_name, "Employee ID:", payslip.emp_id],
            ["Position:", payslip.position or "Staff", "Department:", payslip.dept or "Operations"],
            ["Cutoff Period:", payslip.cutoff_label, "Pay Date:", payslip.pay_date],
            ["Payroll Status:", payslip.status, "Payslip Ref:", payslip.id],
        ],
        colWidths=[1.25 * inch, 2.55 * inch, 1.15 * inch, 2.35 * inch],
    )
    info_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (0, -1), LIGHT_BG),
                ("BACKGROUND", (2, 0), (2, -1), LIGHT_BG),
                ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                ("FONTNAME", (2, 0), (2, -1), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                ("BOX", (0, 0), (-1, -1), 0.6, BORDER),
                ("INNERGRID", (0, 0), (-1, -1), 0.4, BORDER),
                ("PADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    story.append(info_tbl)
    story.append(Paragraph("Earnings &amp; Statutory Deductions (PHP)", sec_style))

    gross = round(float(payslip.basic_salary_php) + float(payslip.overtime_allowances_php), 2)
    tot_ded = round(
        float(payslip.sss_php) + float(payslip.philhealth_php) + float(payslip.pagibig_php) + float(payslip.withholding_tax_php),
        2,
    )
    pay_rows = [
        ["EARNINGS", "AMOUNT (PHP)", "STATUTORY DEDUCTIONS (PH)", "AMOUNT (PHP)"],
        ["Semi-Monthly Basic Salary", f"PHP {payslip.basic_salary_php:,.2f}", "SSS Contribution", f"PHP {payslip.sss_php:,.2f}"],
        ["Overtime & Allowances", f"PHP {payslip.overtime_allowances_php:,.2f}", "PhilHealth Contribution", f"PHP {payslip.philhealth_php:,.2f}"],
        ["", "", "Pag-IBIG (HDMF) Contribution", f"PHP {payslip.pagibig_php:,.2f}"],
        ["", "", "Withholding Tax (BIR)", f"PHP {payslip.withholding_tax_php:,.2f}"],
        ["GROSS PAY", f"PHP {gross:,.2f}", "TOTAL DEDUCTIONS", f"PHP {tot_ded:,.2f}"],
    ]
    pay_tbl = Table(pay_rows, colWidths=[2.15 * inch, 1.45 * inch, 2.25 * inch, 1.45 * inch])
    pay_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), NAVY),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("BACKGROUND", (0, -1), (-1, -1), LIGHT_BG),
                ("FONTNAME", (0, -1), (-1, -1), "Helvetica-Bold"),
                ("ALIGN", (1, 1), (1, -1), "RIGHT"),
                ("ALIGN", (3, 1), (3, -1), "RIGHT"),
                ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                ("BOX", (0, 0), (-1, -1), 0.6, BORDER),
                ("INNERGRID", (0, 0), (-1, -1), 0.4, BORDER),
                ("PADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    story.append(pay_tbl)
    story.append(Spacer(1, 10))

    net_tbl = Table(
        [[
            Paragraph("<b>NET TAKE-HOME PAY (SEMI-MONTHLY CUTOFF)</b>", ParagraphStyle("NetL", parent=styles["Normal"], fontSize=10, textColor=NAVY)),
            Paragraph(f"<b>PHP {payslip.net_pay_php:,.2f}</b>", ParagraphStyle("NetV", parent=styles["Normal"], fontSize=12, textColor=colors.HexColor("#047857"), alignment=2)),
        ]],
        colWidths=[4.5 * inch, 2.8 * inch],
    )
    net_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#ECFDF5")),
                ("BOX", (0, 0), (-1, -1), 1.0, colors.HexColor("#10B981")),
                ("PADDING", (0, 0), (-1, -1), 8),
            ]
        )
    )
    story.append(net_tbl)
    story.append(Spacer(1, 10))
    story.append(
        Paragraph(
            "This is a computer-generated CPI Philippines semi-monthly payroll statement (1st–15th and 16th–End of Month cutoffs). Confidential — employee eyes only.",
            sub_style,
        )
    )
    doc.build(story)
    buf.seek(0)
    return buf.read()
