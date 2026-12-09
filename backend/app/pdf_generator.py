"""CPI-Branded Confirmation PDF (Agent Copy & Passenger Copy) & Payment Sheet PDF Generator."""
import io
import json
from typing import List

from reportlab.lib import colors
from reportlab.lib.pagesizes import LETTER, landscape
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from app.models import Booking, BookingPassenger, PaymentRequest, PaymentSheet, SheetPrincessPayment, SystemSettings


NAVY = colors.HexColor("#0B1F3A")
SKY = colors.HexColor("#0284C7")
LIGHT_BG = colors.HexColor("#F4F7FB")
BORDER = colors.HexColor("#CBD5E1")
AMBER = colors.HexColor("#D97706")


def generate_confirmation_pdf(
    bookings: List[Booking],
    passengers_by_booking: dict[str, List[BookingPassenger]],
    settings: SystemSettings,
    copy_type: str = "passenger",  # "passenger" or "agent"
) -> bytes:
    """Generate CPI-branded Agent Copy (with commission) or Passenger Copy (hiding commission)."""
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
        "CpiTitle", parent=styles["Heading1"], fontSize=15, textColor=NAVY, spaceAfter=2
    )
    sub_style = ParagraphStyle(
        "CpiSub", parent=styles["Normal"], fontSize=8.5, textColor=colors.HexColor("#475569")
    )
    sec_style = ParagraphStyle(
        "CpiSec", parent=styles["Heading3"], fontSize=9.5, textColor=NAVY, spaceBefore=8, spaceAfter=4
    )
    small_style = ParagraphStyle("CpiSmall", parent=styles["Normal"], fontSize=7.8, leading=10)

    story = []
    copy_label = "AGENT COPY (CONFIDENTIAL - WITH COMMISSION)" if copy_type == "agent" else "PASSENGER COPY"

    # CPI-Branded Header (No Princess Logo per A1)
    header_data = [
        [
            Paragraph("<b>CRUISE PROFESSIONALS, INC (CPI)</b><br/><font size='8' color='#D97706'>Princess Cruises PH · Makati City, Philippines</font>", title_style),
            Paragraph(f"<b>BOOKING CONFIRMATION</b><br/><font size='8.5' color='#0284C7'>{copy_label}</font>", ParagraphStyle("R", parent=styles["Normal"], alignment=2, fontSize=11, textColor=NAVY)),
        ]
    ]
    header_tbl = Table(header_data, colWidths=[4.2 * inch, 3.4 * inch])
    header_tbl.setStyle(TableStyle([("BOTTOMPADDING", (0, 0), (-1, -1), 8), ("LINEBELOW", (0, 0), (-1, 0), 1.5, NAVY)]))
    story.append(header_tbl)
    story.append(Spacer(1, 8))

    for idx, b in enumerate(bookings):
        if idx > 0:
            story.append(Spacer(1, 14))

        pax_rows = passengers_by_booking.get(b.code, [])
        summary_data = [
            ["Booking Code:", b.code, "Voyage / Ship:", f"{b.voyage} · {b.ship}"],
            ["Handling Agent / Sheet:", b.sheet_name, "Sailing Date:", b.sailing],
            ["Cabin / Category:", b.cabin, "Full Payment Due:", b.due_date],
            ["Promo Code:", b.promo_code or "Standard", "Status:", b.status],
        ]
        s_tbl = Table(summary_data, colWidths=[1.4 * inch, 2.4 * inch, 1.3 * inch, 2.5 * inch])
        s_tbl.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (0, -1), LIGHT_BG),
                    ("BACKGROUND", (2, 0), (2, -1), LIGHT_BG),
                    ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                    ("FONTNAME", (2, 0), (2, -1), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, -1), 8),
                    ("BOX", (0, 0), (-1, -1), 0.6, BORDER),
                    ("INNERGRID", (0, 0), (-1, -1), 0.4, BORDER),
                    ("PADDING", (0, 0), (-1, -1), 4),
                ]
            )
        )
        story.append(s_tbl)
        story.append(Paragraph(f"Passengers &amp; Pricing ({b.code})", sec_style))

        if copy_type == "agent":
            headers = ["Passenger", "Cruise Rate", "Promo", "Less AGT", "Net Cruise", "Port/NCF", "Taxes", "Total Due", "Paid", "Balance", "TTL RMT", "GSA REV", "OBC (Info)"]
            col_w = [1.30 * inch, 0.54 * inch, 0.45 * inch, 0.52 * inch, 0.56 * inch, 0.52 * inch, 0.48 * inch, 0.56 * inch, 0.48 * inch, 0.56 * inch, 0.54 * inch, 0.54 * inch, 0.55 * inch]
        else:
            headers = ["Passenger", "Cruise Rate", "Promo Disc.", "CFW/Add-ons", "Port/NCF", "Taxes", "Total Due", "Paid", "Balance", "OBC (Info)"]
            col_w = [1.65 * inch, 0.72 * inch, 0.62 * inch, 0.72 * inch, 0.65 * inch, 0.60 * inch, 0.72 * inch, 0.62 * inch, 0.68 * inch, 0.62 * inch]

        rows_data = [headers]
        for p in pax_rows:
            paid_p = abs(p.dep_fcd + p.full_paid)
            addons = p.cfw + p.trfs + p.pckgs + p.flight_choice + p.air_fees
            promo_disc = float(getattr(p, "promo_discount", 0.0) or 0.0)
            obc_p = float(getattr(p, "onboard_credit", 0.0) or 0.0)
            if copy_type == "agent":
                rows_data.append(
                    [
                        Paragraph(p.full_name, small_style),
                        f"${p.cruise_rate:,.2f}",
                        f"-${promo_disc:,.2f}" if promo_disc else "-",
                        f"(${abs(p.less_agt):,.2f})",
                        f"${p.net_cruise:,.2f}",
                        f"${p.port_expenses:,.2f}",
                        f"${p.govt_taxes:,.2f}",
                        f"${p.total_due:,.2f}",
                        f"${paid_p:,.2f}",
                        f"${p.balance_due:,.2f}",
                        f"${p.ttl_rmt_to_pcla:,.2f}",
                        f"${p.gsa_rev:,.2f}",
                        f"${obc_p:,.2f}" if obc_p else "-",
                    ]
                )
            else:
                gross_cruise = max(0.0, round(p.cruise_rate - promo_disc, 2))
                gross_total = round(gross_cruise + p.fcc_goodwill + addons + p.port_expenses + p.govt_taxes, 2)
                gross_bal = round(gross_total - paid_p, 2)
                rows_data.append(
                    [
                        Paragraph(p.full_name, small_style),
                        f"${p.cruise_rate:,.2f}",
                        f"-${promo_disc:,.2f}" if promo_disc else "-",
                        f"${addons:,.2f}",
                        f"${p.port_expenses:,.2f}",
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
                    ("FONTSIZE", (0, 0), (-1, -1), 7.5),
                    ("ALIGN", (1, 1), (-1, -1), "RIGHT"),
                    ("BOX", (0, 0), (-1, -1), 0.6, BORDER),
                    ("INNERGRID", (0, 0), (-1, -1), 0.4, BORDER),
                    ("PADDING", (0, 0), (-1, -1), 4),
                ]
            )
        )
        story.append(p_tbl)
        total_obc = sum(float(getattr(p, "onboard_credit", 0.0) or 0.0) for p in pax_rows)
        if copy_type == "agent" and pax_rows:
            rmt_cabin = sum(p.ttl_rmt_to_pcla for p in pax_rows)
            gsa_cabin = sum(p.gsa_rev for p in pax_rows)
            comm_fare_cabin = sum(p.comm_fare for p in pax_rows)
            story.append(
                Paragraph(
                    f"<b>Agent Totals ({b.code}):</b> COMM FARE ${comm_fare_cabin:,.2f} &nbsp;|&nbsp; "
                    f"RMT / CABIN (TTL RMT TO PC-LA) ${rmt_cabin:,.2f} &nbsp;|&nbsp; "
                    f"GSA REV ${gsa_cabin:,.2f} &nbsp;|&nbsp; Agent Comm: {b.agent_comm_pct}% &nbsp;|&nbsp; "
                    f"Onboard Credit (Info Only): ${total_obc:,.2f}",
                    small_style,
                )
            )
        elif pax_rows and total_obc > 0:
            story.append(
                Paragraph(
                    f"<b>Onboard Credit ({b.code}, Informational Only — not deducted from Total Due):</b> ${total_obc:,.2f}",
                    small_style,
                )
            )

        # Cancellations if present
        try:
            canc = json.loads(b.cancellations_json or "[]")
        except Exception:
            canc = []
        if canc:
            story.append(Paragraph("Cancellation Schedule", sec_style))
            c_rows = [["Days / Date", "Cancellation Fee"]] + [[c.get("days", c.get("date", "")), c.get("fee", "")] for c in canc]
            c_tbl = Table(c_rows, colWidths=[3.0 * inch, 4.6 * inch])
            c_tbl.setStyle(
                TableStyle(
                    [
                        ("BACKGROUND", (0, 0), (-1, 0), LIGHT_BG),
                        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                        ("FONTSIZE", (0, 0), (-1, -1), 7.5),
                        ("BOX", (0, 0), (-1, -1), 0.5, BORDER),
                        ("INNERGRID", (0, 0), (-1, -1), 0.4, BORDER),
                        ("PADDING", (0, 0), (-1, -1), 3),
                    ]
                )
            )
            story.append(c_tbl)

    story.append(Spacer(1, 8))
    story.append(Paragraph("Dining &amp; Important Notes", sec_style))
    story.append(Paragraph(f"<b>Dining:</b> {settings.dining_text}", small_style))
    if settings.promo_conditions:
        story.append(Paragraph(f"<b>Promo Conditions:</b> {settings.promo_conditions.replace(chr(10), '<br/>')}", small_style))
    if settings.important_notes:
        story.append(Paragraph(f"<b>Important Notes:</b> {settings.important_notes}", small_style))
    if settings.fixed_notes:
        story.append(Paragraph(f"<b>Notes:</b> {settings.fixed_notes.replace(chr(10), '<br/>')}", small_style))
    story.append(Spacer(1, 6))
    story.append(
        Paragraph(
            "<b>CPI Bank Details:</b> BPI Salcedo Tordesillas (0364-0106-05) | BDO La Fuerza Branch (1048-8004-9231) · Account: CRUISE PROFESSIONALS, INC",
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
        addons = p.cfw + p.trfs + p.pckgs + p.flight_choice + p.air_fees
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
        f"{sum(p.cfw+p.trfs+p.pckgs+p.flight_choice+p.air_fees for p in passengers):,.2f}",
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
