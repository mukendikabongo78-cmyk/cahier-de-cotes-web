import os
import sys
import subprocess
import platform
import sqlite3
from reportlab.lib.pagesizes import A4
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, Image, PageBreak
from reportlab.lib.units import cm

from models.ecole import Ecole
from models.eleve import Eleve
from models.cote import Cote
from models.evaluation import Evaluation
from database.db_manager import DB_NAME


def obtenir_chemin_bureau():
    """Retourne le chemin d'accès au Bureau de l'ordinateur de l'utilisateur."""
    bureau = os.path.join(os.path.expanduser('~'), 'Desktop')
    if not os.path.exists(bureau):
        bureau = os.path.join(os.path.expanduser('~'), 'Bureau')
    return bureau


def obtenir_titulaire_par_classe(classe):
    """Récupère le nom du titulaire spécifique à la classe depuis la base de données."""
    try:
        if not os.path.exists(DB_NAME):
            return ""
        conn = sqlite3.connect(DB_NAME)
        cursor = conn.cursor()
        cursor.execute("SELECT nom_titulaire FROM titulaires_classe WHERE classe = ?", (classe,))
        row = cursor.fetchone()
        conn.close()
        if row and row[0]:
            return row[0]
    except Exception as e:
        print(f"Erreur lecture titulaire pour la classe {classe} : {e}")
    return ""


def construire_elements_page_grille(classe, cours, ecole, styles, periode_filtre="TOUT"):
    """
    Construit et retourne la liste des éléments Platypus (story) pour UNE seule classe.
    Prend en compte le filtre par période : 'TOUT', 'P1', 'P2', 'P3', 'P4', 'S1' (Trimestre 1), 'S2' (Trimestre 2).
    Affiche les échecs en rouge selon la pondération de chaque rubrique.
    """
    eleves = Eleve.obtenir_par_classe(classe)
    max_p = Evaluation.obtenir_max_periode(cours)

    m = int(max_p) if max_p else 10
    m_exam = m * 2
    m_sem = m * 4
    m_gen = m * 8

    story_page = []

    # Styles
    header_title_style = styles['HeaderTitle']
    header_sub_style = styles['HeaderSub']
    header_text_style = styles['HeaderText']
    meta_style_left = styles['MetaLeft']
    meta_style_right = styles['MetaRight']
    title_grille_style = styles['TitleGrille']
    cell_style_left = styles['CellLeft']
    cell_style_center = styles['CellCenter']
    cell_style_red = styles['CellCenterRed']
    cell_header_style = styles['CellHeader']

    # Helper pour formater les notes et appliquer la couleur rouge en cas d'échec
    def fmt(v, max_valeur):
        try:
            val = float(v or 0)
            if val > 0:
                val_entier = int(round(val))
                if val < (max_valeur / 2.0):
                    return Paragraph(str(val_entier), cell_style_red)
                return Paragraph(str(val_entier), cell_style_center)
            return Paragraph("", cell_style_center)
        except (ValueError, TypeError):
            return Paragraph("", cell_style_center)

    # ---------------------------------------------------------
    # 1. EN-TÊTE : LOGO + COORDONNÉES DE L'ÉCOLE (DYNAMIQUE)
    # ---------------------------------------------------------
    nom_sec = ecole.nom_ecole.upper() if ecole.nom_ecole else "RÉPUBLIQUE DÉMOCRATIQUE DU CONGO"
    devise_sec = ecole.devise if ecole.devise else "Paix - Justice - Travail"
    phones_sec = f"Tél : {ecole.telephones}" if ecole.telephones else ""
    adresse_sec = ecole.adresse if ecole.adresse else ""
    ville_sec = ecole.ville if ecole.ville else ""

    p_nom = Paragraph(nom_sec, header_title_style)
    p_devise = Paragraph(f"<i>{devise_sec}</i>", header_sub_style)
    p_phones = Paragraph(phones_sec, header_text_style)
    p_adresse = Paragraph(adresse_sec, header_text_style)
    p_ville = Paragraph(ville_sec, header_text_style)

    col_coords = [p_nom, Spacer(1, 2), p_devise, Spacer(1, 2), p_phones, Spacer(1, 2), p_adresse, Spacer(1, 2), p_ville]

    logo_widget = ""
    if ecole.logo_path and os.path.exists(ecole.logo_path):
        try:
            logo_widget = Image(ecole.logo_path, width=2.2 * cm, height=2.2 * cm)
        except Exception:
            logo_widget = Paragraph("", header_text_style)
    else:
        logo_widget = Paragraph("", header_text_style)

    header_table_data = [[logo_widget, col_coords]]
    header_table = Table(header_table_data, colWidths=[2.5 * cm, 15.5 * cm])

    header_table.setStyle(TableStyle([
        ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
        ('ALIGN', (0, 0), (0, 0), 'CENTER'),
        ('LEFTPADDING', (0, 0), (-1, -1), 0),
        ('RIGHTPADDING', (0, 0), (-1, -1), 0),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 0),
        ('TOPPADDING', (0, 0), (-1, -1), 0),
    ]))

    story_page.append(header_table)
    story_page.append(Spacer(1, 15))

    # ---------------------------------------------------------
    # 2. INFOS PROFESSEUR, CLASSE, COURS, TITULAIRE (AUTOMATISÉ PAR CLASSE)
    # ---------------------------------------------------------
    prof_text = ecole.professeur if ecole.professeur else "...................."

    # Récupération automatique du titulaire spécifique à la classe en cours d'impression
    titulaire_classe = obtenir_titulaire_par_classe(classe)
    if not titulaire_classe and hasattr(ecole, 'titulaire') and ecole.titulaire:
        titulaire_classe = ecole.titulaire
    titulaire_text = titulaire_classe if titulaire_classe else "...................."

    left_meta = Paragraph(f"PROFESSEUR : {prof_text}<br/><br/>CLASSE : {classe}", meta_style_left)
    right_meta = Paragraph(f"COURS : {cours.upper()}<br/><br/>TITULAIRE : {titulaire_text}", meta_style_right)

    meta_table = Table([[left_meta, right_meta]], colWidths=[9 * cm, 9 * cm])

    meta_table.setStyle(TableStyle([
        ('VALIGN', (0, 0), (-1, -1), 'TOP'),
        ('LEFTPADDING', (0, 0), (-1, -1), 0),
        ('RIGHTPADDING', (0, 0), (-1, -1), 0),
    ]))

    story_page.append(meta_table)
    story_page.append(Spacer(1, 12))

    # Titre dynamique de la grille selon la sélection
    titre_text = "GRILLE DES POINTS"
    if periode_filtre in ["P1", "P2", "P3", "P4"]:
        titre_text = f"GRILLE DES POINTS - PÉRIODE {periode_filtre}"
    elif periode_filtre == "S1":
        titre_text = f"GRILLE DES POINTS - PREMIER TRIMESTRE (S1)"
    elif periode_filtre == "S2":
        titre_text = f"GRILLE DES POINTS - DEUXIÈME TRIMESTRE (S2)"

    story_page.append(Paragraph(titre_text, title_grille_style))
    story_page.append(Spacer(1, 10))

    # ---------------------------------------------------------
    # 3. CONSTRUCTION DU TABLEAU DES COTES ET EN-TÊTES
    # ---------------------------------------------------------
    if periode_filtre == "P1":
        headers_l1 = [Paragraph("N°", cell_header_style), Paragraph("NOM & POST-NOM", cell_header_style),
                      Paragraph("P1", cell_header_style)]
        headers_l2 = ["", "", Paragraph(str(m), cell_header_style)]
        col_widths = [1.5 * cm, 13.5 * cm, 3.0 * cm]

    elif periode_filtre == "P2":
        headers_l1 = [Paragraph("N°", cell_header_style), Paragraph("NOM & POST-NOM", cell_header_style),
                      Paragraph("P2", cell_header_style)]
        headers_l2 = ["", "", Paragraph(str(m), cell_header_style)]
        col_widths = [1.5 * cm, 13.5 * cm, 3.0 * cm]

    elif periode_filtre == "P3":
        headers_l1 = [Paragraph("N°", cell_header_style), Paragraph("NOM & POST-NOM", cell_header_style),
                      Paragraph("P3", cell_header_style)]
        headers_l2 = ["", "", Paragraph(str(m), cell_header_style)]
        col_widths = [1.5 * cm, 13.5 * cm, 3.0 * cm]

    elif periode_filtre == "P4":
        headers_l1 = [Paragraph("N°", cell_header_style), Paragraph("NOM & POST-NOM", cell_header_style),
                      Paragraph("P4", cell_header_style)]
        headers_l2 = ["", "", Paragraph(str(m), cell_header_style)]
        col_widths = [1.5 * cm, 13.5 * cm, 3.0 * cm]

    elif periode_filtre == "S1":
        headers_l1 = [
            Paragraph("N°", cell_header_style), Paragraph("NOM & POST-NOM", cell_header_style),
            Paragraph("P1", cell_header_style), Paragraph("P2", cell_header_style),
            Paragraph("EX<sub>1</sub>", cell_header_style), Paragraph("T<sub>1</sub>", cell_header_style)
        ]
        headers_l2 = [
            "", "", Paragraph(str(m), cell_header_style), Paragraph(str(m), cell_header_style),
            Paragraph(str(m_exam), cell_header_style), Paragraph(str(m_sem), cell_header_style)
        ]
        col_widths = [1.2 * cm, 9.6 * cm, 1.8 * cm, 1.8 * cm, 2.0 * cm, 2.0 * cm]

    elif periode_filtre == "S2":
        headers_l1 = [
            Paragraph("N°", cell_header_style), Paragraph("NOM & POST-NOM", cell_header_style),
            Paragraph("P<sub>3</sub>", cell_header_style), Paragraph("P<sub>4</sub>", cell_header_style),
            Paragraph("EX<sub>2</sub>", cell_header_style), Paragraph("T<sub>2</sub>", cell_header_style),
            Paragraph("T.G", cell_header_style)
        ]
        headers_l2 = [
            "", "", Paragraph(str(m), cell_header_style), Paragraph(str(m), cell_header_style),
            Paragraph(str(m_exam), cell_header_style), Paragraph(str(m_sem), cell_header_style),
            Paragraph(str(m_gen), cell_header_style)
        ]
        col_widths = [1.2 * cm, 8.0 * cm, 1.7 * cm, 1.7 * cm, 1.8 * cm, 1.8 * cm, 2.2 * cm]

    else:  # TOUT
        headers_l1 = [
            Paragraph("N°", cell_header_style), Paragraph("NOM & POST-NOM", cell_header_style),
            Paragraph("P1", cell_header_style), Paragraph("P2", cell_header_style),
            Paragraph("EX<sub>1</sub>", cell_header_style), Paragraph("T<sub>1</sub>", cell_header_style),
            Paragraph("P<sub>3</sub>", cell_header_style), Paragraph("P<sub>4</sub>", cell_header_style),
            Paragraph("EX<sub>2</sub>", cell_header_style), Paragraph("T<sub>2</sub>", cell_header_style),
            Paragraph("T.G", cell_header_style)
        ]
        headers_l2 = [
            "", "", Paragraph(str(m), cell_header_style), Paragraph(str(m), cell_header_style),
            Paragraph(str(m_exam), cell_header_style), Paragraph(str(m_sem), cell_header_style),
            Paragraph(str(m), cell_header_style), Paragraph(str(m), cell_header_style),
            Paragraph(str(m_exam), cell_header_style), Paragraph(str(m_sem), cell_header_style),
            Paragraph(str(m_gen), cell_header_style)
        ]
        col_widths = [1.0 * cm, 6.2 * cm, 1.2 * cm, 1.2 * cm, 1.3 * cm, 1.3 * cm, 1.2 * cm, 1.2 * cm, 1.3 * cm,
                      1.3 * cm, 1.3 * cm]

    table_data = [headers_l1, headers_l2]
    total_lignes = max(len(eleves), 10)

    for idx in range(total_lignes):
        num_str = f"{idx + 1:02d}"
        if idx < len(eleves):
            e = eleves[idx]
            cote = Cote.obtenir_par_eleve_et_cours(e.id, cours)

            if periode_filtre == "P1":
                row = [Paragraph(num_str, cell_style_center), Paragraph(e.nom_complet, cell_style_left),
                       fmt(cote.p1, m)]
            elif periode_filtre == "P2":
                row = [Paragraph(num_str, cell_style_center), Paragraph(e.nom_complet, cell_style_left),
                       fmt(cote.p2, m)]
            elif periode_filtre == "P3":
                row = [Paragraph(num_str, cell_style_center), Paragraph(e.nom_complet, cell_style_left),
                       fmt(cote.p3, m)]
            elif periode_filtre == "P4":
                row = [Paragraph(num_str, cell_style_center), Paragraph(e.nom_complet, cell_style_left),
                       fmt(cote.p4, m)]
            elif periode_filtre == "S1":
                row = [
                    Paragraph(num_str, cell_style_center), Paragraph(e.nom_complet, cell_style_left),
                    fmt(cote.p1, m), fmt(cote.p2, m),
                    fmt(cote.exam_s1, m_exam), fmt(cote.total_s1, m_sem)
                ]
            elif periode_filtre == "S2":
                row = [
                    Paragraph(num_str, cell_style_center), Paragraph(e.nom_complet, cell_style_left),
                    fmt(cote.p3, m), fmt(cote.p4, m),
                    fmt(cote.exam_s2, m_exam), fmt(cote.total_s2, m_sem),
                    fmt(cote.total_general, m_gen)
                ]
            else:  # TOUT
                row = [
                    Paragraph(num_str, cell_style_center), Paragraph(e.nom_complet, cell_style_left),
                    fmt(cote.p1, m), fmt(cote.p2, m),
                    fmt(cote.exam_s1, m_exam), fmt(cote.total_s1, m_sem),
                    fmt(cote.p3, m), fmt(cote.p4, m),
                    fmt(cote.exam_s2, m_exam), fmt(cote.total_s2, m_sem),
                    fmt(cote.total_general, m_gen)
                ]
        else:
            nb_cols_vides = len(headers_l1) - 2
            row = [Paragraph(num_str, cell_style_center), Paragraph("", cell_style_left)] + [
                Paragraph("", cell_style_center) for _ in range(nb_cols_vides)]

        table_data.append(row)

    grid_table = Table(table_data, colWidths=col_widths, repeatRows=2)

    t_style = [
        ('GRID', (0, 0), (-1, -1), 0.8, colors.black),
        ('SPAN', (0, 0), (0, 1)),
        ('SPAN', (1, 0), (1, 1)),
        ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
        ('TOPPADDING', (0, 0), (-1, -1), 3),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 3),
        ('LEFTPADDING', (0, 0), (-1, -1), 4),
        ('RIGHTPADDING', (0, 0), (-1, -1), 4),
    ]

    grid_table.setStyle(TableStyle(t_style))
    story_page.append(grid_table)

    return story_page


def generer_styles_communs():
    """Initialise et retourne le dictionnaire des styles ReportLab."""
    styles = getSampleStyleSheet()

    custom_styles = {
        'HeaderTitle': ParagraphStyle('HeaderTitle', fontName='Times-Bold', fontSize=15, leading=17, alignment=1,
                                      textColor=colors.HexColor('#2C3E50')),
        'HeaderSub': ParagraphStyle('HeaderSub', fontName='Times-Italic', fontSize=9, leading=11, alignment=1),
        'HeaderText': ParagraphStyle('HeaderText', fontName='Times-Roman', fontSize=9.5, leading=12, alignment=1),
        'MetaLeft': ParagraphStyle('MetaLeft', fontName='Times-Bold', fontSize=11, leading=14, alignment=0),
        'MetaRight': ParagraphStyle('MetaRight', fontName='Times-Bold', fontSize=11, leading=14, alignment=2),
        'TitleGrille': ParagraphStyle('TitleGrille', fontName='Times-Bold', fontSize=13, leading=16, alignment=1),
        'CellLeft': ParagraphStyle('CellLeft', fontName='Times-Roman', fontSize=9.5, leading=11, alignment=0),
        'CellCenter': ParagraphStyle('CellCenter', fontName='Times-Roman', fontSize=9.5, leading=11, alignment=1),
        'CellCenterRed': ParagraphStyle('CellCenterRed', fontName='Times-Bold', fontSize=9.5, leading=11, alignment=1,
                                        textColor=colors.HexColor('#D9534F')),
        'CellHeader': ParagraphStyle('CellHeader', fontName='Times-Bold', fontSize=9.5, leading=11, alignment=1)
    }
    styles.byName.update(custom_styles)
    return custom_styles


def generer_grille_pdf(classe, cours, chemin_sortie=None, periode_filtre="TOUT"):
    """
    Génère un fichier PDF pour UNE SEULE classe et le sauvegarde sur le Bureau.
    """
    if chemin_sortie is None:
        bureau = obtenir_chemin_bureau()
        nom_fichier = f"Grille_{classe.replace(' ', '_')}_{cours.replace(' ', '_')}_{periode_filtre}.pdf"
        chemin_sortie = os.path.join(bureau, nom_fichier)

    ecole = Ecole.obtenir_infos()
    styles = generer_styles_communs()

    doc = SimpleDocTemplate(
        chemin_sortie,
        pagesize=A4,
        rightMargin=1.5 * cm,
        leftMargin=1.5 * cm,
        topMargin=1.2 * cm,
        bottomMargin=1.2 * cm
    )

    story = construire_elements_page_grille(classe, cours, ecole, styles, periode_filtre)
    doc.build(story)
    return chemin_sortie


def generer_toutes_les_grilles_pdf(liste_classes, cours, chemin_sortie=None, periode_filtre="TOUT"):
    """
    Génère UN SEUL fichier PDF multi-pages regroupant TOUTES les classes passées en paramètre.
    Chaque classe occupe une page distincte.
    """
    if chemin_sortie is None:
        bureau = obtenir_chemin_bureau()
        nom_fichier = f"Grilles_Toutes_Classes_{cours.replace(' ', '_')}_{periode_filtre}.pdf"
        chemin_sortie = os.path.join(bureau, nom_fichier)

    ecole = Ecole.obtenir_infos()
    styles = generer_styles_communs()

    doc = SimpleDocTemplate(
        chemin_sortie,
        pagesize=A4,
        rightMargin=1.5 * cm,
        leftMargin=1.5 * cm,
        topMargin=1.2 * cm,
        bottomMargin=1.2 * cm
    )

    story_globale = []

    for index, cl in enumerate(liste_classes):
        elements_classe = construire_elements_page_grille(cl, cours, ecole, styles, periode_filtre)
        story_globale.extend(elements_classe)

        # Ajout d'un saut de page entre chaque classe (sauf après la dernière)
        if index < len(liste_classes) - 1:
            story_globale.append(PageBreak())

    doc.build(story_globale)
    return chemin_sortie


def imprimer_fichier_pdf(chemin_pdf):
    """
    Envoie le fichier PDF directement à l'imprimante par défaut du système.
    """
    if not os.path.exists(chemin_pdf):
        return False, "Le fichier PDF à imprimer n'existe pas."

    try:
        syst = platform.system()
        if syst == "Windows":
            os.startfile(chemin_pdf, "print")
        elif syst == "Darwin":  # macOS
            subprocess.run(["lpr", chemin_pdf], check=True)
        else:  # Linux / Unix
            subprocess.run(["lpr", chemin_pdf], check=True)
        return True, "Impression lancée avec succès !"
    except Exception as e:
        return False, f"Erreur lors de l'impression : {str(e)}"