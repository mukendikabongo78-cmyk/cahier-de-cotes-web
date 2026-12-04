import os
import sqlite3
from reportlab.lib.pagesizes import A4
from reportlab.lib import colors
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak, Image as RLImage
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle


class IDCardPDFGenerator:
    def __init__(self, db_path):
        self.db_path = db_path

    def recuperer_config_ecole(self):
        """Récupère les paramètres de l'école depuis la base de données."""
        config = {
            "denomination": "COLLÈGE SAINT ANDRÉ",
            "code_ecole": "",
            "pays": "RÉPUBLIQUE DÉMOCRATIQUE DU CONGO",
            "ministere": "MINISTÈRE DE L'ENSEIGNEMENT PRIMAIRE, SECONDAIRE ET PROFESSIONNEL",
            "niveau": "ENSEIGNEMENT SECONDAIRE",
            "logo_path": ""
        }
        try:
            conn = sqlite3.connect(self.db_path)
            cur = conn.cursor()
            cur.execute("PRAGMA table_info(ecole_config)")
            colonnes = [info[1] for info in cur.fetchall()]

            query = "SELECT denomination, code_ecole, pays, ministere, logo_path"
            if "niveau" in colonnes:
                query += ", niveau"
            else:
                query += ", '' as niveau"

            query += " FROM ecole_config LIMIT 1"
            cur.execute(query)
            row = cur.fetchone()
            conn.close()
            if row:
                if row[0]: config["denomination"] = row[0]
                if row[1]: config["code_ecole"] = row[1]
                if row[2]: config["pays"] = str(row[2]).upper()
                if row[3]: config["ministere"] = str(row[3]).upper()
                if row[4]: config["logo_path"] = row[4]
                if len(row) > 5 and row[5]: config["niveau"] = str(row[5]).upper()
        except Exception as e:
            print(f"Erreur lecture config école pour PDF : {e}")
        return config

    def recuperer_donnees_eleve(self, eleve_id):
        """Récupère toutes les informations d'un élève par son ID."""
        try:
            conn = sqlite3.connect(self.db_path)
            conn.row_factory = sqlite3.Row
            cur = conn.cursor()
            cur.execute("SELECT * FROM eleves WHERE id = ?", (eleve_id,))
            row = cur.fetchone()
            conn.close()
            return dict(row) if row else None
        except Exception as e:
            print(f"Erreur lecture élève pour PDF : {e}")
            return None

    def generer_carte_eleve(self, eleve_id, output_pdf_path):
        """Génère le PDF de 4 pages pour un seul élève en s'appuyant sur la méthode de groupe."""
        return self.generer_cartes_groupe([eleve_id], output_pdf_path)

    def generer_cartes_groupe(self, eleves_ids, output_pdf_path):
        """Génère UN SEUL fichier PDF contenant les cartes de plusieurs élèves (4 pages par élève)."""
        if not eleves_ids:
            print("Aucun élève trouvé pour la génération du groupe.")
            return False

        config = self.recuperer_config_ecole()

        # Format Quart de page A4 stable (~ A6 vertical : 105 x 148.5 mm -> 297.64 x 420.94 points)
        largeur_carte = 297.64
        hauteur_carte = 420.94

        doc = SimpleDocTemplate(
            output_pdf_path,
            pagesize=(largeur_carte, hauteur_carte),
            leftMargin=10, rightMargin=10, topMargin=10, bottomMargin=10
        )

        story = []
        styles = getSampleStyleSheet()

        # Styles typographiques avec taille agrandie et interlignages aérés (facteur ~2.5)
        style_centre = ParagraphStyle(
            'Centre', parent=styles['Normal'], alignment=1, fontSize=11, leading=16, fontName="Helvetica-Bold"
        )
        style_pays = ParagraphStyle(
            'PaysTitre', parent=styles['Normal'], alignment=1, fontSize=13, leading=18, fontName="Helvetica-Bold"
        )
        style_titre_grand = ParagraphStyle(
            'TitreGrand', parent=styles['Normal'], alignment=1, fontSize=11, leading=15, fontName="Helvetica-Bold"
        )
        style_texte = ParagraphStyle(
            'TexteNormal', parent=styles['Normal'], fontSize=8.5, leading=14, fontName="Helvetica"
        )
        style_texte_gras = ParagraphStyle(
            'TexteGras', parent=styles['Normal'], fontSize=9, leading=14, fontName="Helvetica-Bold"
        )

        def ajouter_bordure(canvas_obj, doc_obj):
            """Dessine une bordure nette autour de chaque page carte."""
            canvas_obj.saveState()
            canvas_obj.setStrokeColor(colors.black)
            canvas_obj.setLineWidth(1)
            canvas_obj.rect(8, 8, largeur_carte - 16, hauteur_carte - 16)
            canvas_obj.restoreState()

        for eleve_id in eleves_ids:
            eleve = self.recuperer_donnees_eleve(eleve_id)
            if not eleve:
                continue

            # ====================================================
            # PAGE 1 : COUVERTURE / DOS (Dénomination & Code École)
            # ====================================================
            story.append(Spacer(1, 15))
            story.append(Paragraph("DÉNOMINATION DE L'ÉCOLE :", style_texte_gras))
            story.append(Spacer(1, 8))
            story.append(Paragraph(f"<b>{config['denomination']}</b>", style_titre_grand))
            story.append(Spacer(1, 25))
            story.append(Paragraph("CODE ECOLE :", style_texte_gras))
            story.append(Spacer(1, 8))

            code_ecole_val = config['code_ecole'] or "      "
            cases_data = [[c for c in code_ecole_val.ljust(6)[:6]]]
            t_cases = Table(cases_data, colWidths=[18] * 6, rowHeights=[20])
            t_cases.setStyle(TableStyle([
                ('BOX', (0, 0), (-1, -1), 1, colors.black),
                ('INNERGRID', (0, 0), (-1, -1), 0.5, colors.black),
                ('ALIGN', (0, 0), (-1, -1), 'CENTER'),
                ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
            ]))
            story.append(t_cases)
            story.append(Spacer(1, 160))
            story.append(Paragraph("N° D'ORDRE : .................... / 20......", style_texte))
            story.append(PageBreak())

            # ====================================================
            # PAGE 2 : RECTO OFFICIEL (Ministère & Armoiries agrandies)
            # ====================================================
            story.append(Spacer(1, 10))
            pays_upper = config['pays'] if config['pays'] else "RÉPUBLIQUE DÉMOCRATIQUE DU CONGO"
            story.append(Paragraph(f"<b>{pays_upper}</b>", style_pays))
            story.append(Spacer(1, 10))

            if config['logo_path'] and os.path.exists(config['logo_path']):
                try:
                    # Logo agrandi en largeur et hauteur
                    story.append(RLImage(config['logo_path'], width=65, height=65))
                    story.append(Spacer(1, 10))
                except:
                    pass

            ministere_upper = config['ministere'] if config[
                'ministere'] else "MINISTÈRE DE L'ENSEIGNEMENT PRIMAIRE, SECONDAIRE ET PROFESSIONNEL"
            story.append(Paragraph(f"{ministere_upper}", style_centre))
            story.append(Spacer(1, 20))
            story.append(Paragraph("<b>CARTE D'IDENTIFICATION DE L'ÉLÈVE</b>", style_titre_grand))
            story.append(Spacer(1, 25))
            niveau_enseignement = config.get('niveau', 'ENSEIGNEMENT SECONDAIRE')
            story.append(Paragraph(f"<b>{niveau_enseignement}</b>", style_centre))
            story.append(PageBreak())

            # ====================================================
            # PAGE 3 : IDENTITÉ & PHOTO DANS LE COIN SUPÉRIEUR DROIT
            # ====================================================
            story.append(Spacer(1, 6))
            story.append(Paragraph("<b>IDENTITE DE L'ELEVE</b>", style_titre_grand))
            story.append(Spacer(1, 8))

            # Sécurisation robuste contre les valeurs None de SQLite
            nom_txt = (eleve.get('nom') or '').upper()
            postnom_txt = (eleve.get('postnom') or '').upper()
            prenom_txt = (eleve.get('prenom') or '').upper()
            sexe_txt = (eleve.get('genre') or 'M').upper()
            dat_nais = eleve.get('date_naissance') or ''
            lieu_nais = (eleve.get('lieu_naissance') or '').upper()
            adresse_txt = (eleve.get('adresse') or '').upper()
            prov_txt = (eleve.get('province_origine') or '').upper()
            ter_txt = (eleve.get('territoire') or '').upper()
            sect_txt = (eleve.get('secteur') or '').upper()
            vil_txt = (eleve.get('village') or '').upper()
            tel_txt = eleve.get('telephone') or ''

            infos_texte = [
                f"<b>NOM :</b> {nom_txt}",
                f"<b>POST-NOM :</b> {postnom_txt}",
                f"<b>PRENOM :</b> {prenom_txt}",
                f"<b>SEXE :</b> {sexe_txt}",
                f"<b>NE(E) A :</b> {lieu_nais}",
                f"<b>LE :</b> {dat_nais}",
                f"<b>ADRESSE :</b> {adresse_txt}",
                f"<b>PROVINCE :</b> {prov_txt}",
                f"<b>TERRITOIRE :</b> {ter_txt}",
                f"<b>SECTEUR :</b> {sect_txt}",
                f"<b>VILLAGE :</b> {vil_txt}",
                f"<b>TELEPHONE :</b> {tel_txt}"
            ]

            col_gauche_content = []
            for ligne in infos_texte:
                col_gauche_content.append(Paragraph(ligne, style_texte))
                col_gauche_content.append(Spacer(1, 2.5))

            # Gestion robuste du chemin de la photo
            photo_path = eleve.get('photo')
            if photo_path:
                photo_path = str(photo_path).strip('"\'')

            img_flowable = None
            if photo_path and os.path.exists(photo_path):
                try:
                    img_flowable = RLImage(photo_path, width=52, height=65)
                except Exception as e:
                    print(f"Erreur chargement image photo : {e}")

            if not img_flowable:
                img_flowable = Paragraph("[ Photo ]", style_texte)

            # Tableau à deux colonnes : Infos à gauche, Photo dans le coin supérieur droit
            table_id_data = [
                [col_gauche_content, img_flowable]
            ]
            t_id = Table(table_id_data, colWidths=[185, 85])
            t_id.setStyle(TableStyle([
                ('VALIGN', (0, 0), (-1, -1), 'TOP'),
                ('ALIGN', (1, 0), (1, 0), 'RIGHT'),
                ('TOPPADDING', (0, 0), (-1, -1), 0),
                ('BOTTOMPADDING', (0, 0), (-1, -1), 0),
            ]))

            story.append(t_id)
            story.append(Spacer(1, 15))
            story.append(Paragraph("Fait à ......................., le ......../......../20......", style_centre))
            story.append(Spacer(1, 8))
            story.append(Paragraph("Nom et signature du Chef d'Établissement", style_centre))
            story.append(PageBreak())

            # ====================================================
            # PAGE 4 : NUMÉRO D'IDENTIFICATION, PERMANENT ET PARCOURS
            # ====================================================
            story.append(Spacer(1, 6))
            story.append(Paragraph("<b>NUMERO D'IDENTIFICATION</b>", style_centre))
            story.append(Spacer(1, 4))

            # 25 cases pour le numéro d'identification
            t_num_id = Table([[' '] * 25], colWidths=[10.5] * 25, rowHeights=[16])
            t_num_id.setStyle(TableStyle([
                ('BOX', (0, 0), (-1, -1), 1, colors.black),
                ('INNERGRID', (0, 0), (-1, -1), 0.5, colors.black),
                ('ALIGN', (0, 0), (-1, -1), 'CENTER'),
            ]))
            story.append(t_num_id)
            story.append(Spacer(1, 10))

            story.append(Paragraph("<b>NUMERO PERMANENT</b>", style_centre))
            story.append(Spacer(1, 4))

            # 14 cases pour le numéro permanent
            num_perm_val = eleve.get('num_permanent') or ''
            perm_cells = [c for c in num_perm_val.ljust(14)[:14]] if num_perm_val else [' '] * 14
            t_num_perm = Table([perm_cells], colWidths=[19] * 14, rowHeights=[16])
            t_num_perm.setStyle(TableStyle([
                ('BOX', (0, 0), (-1, -1), 1, colors.black),
                ('INNERGRID', (0, 0), (-1, -1), 0.5, colors.black),
                ('ALIGN', (0, 0), (-1, -1), 'CENTER'),
                ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
            ]))
            story.append(t_num_perm)
            story.append(Spacer(1, 10))

            story.append(Paragraph("<b>DATE D'IDENTIFICATION</b>", style_centre))
            story.append(Spacer(1, 4))

            t_date_id = Table([[' '] * 6], colWidths=[40] * 6, rowHeights=[16])
            t_date_id.setStyle(TableStyle([
                ('BOX', (0, 0), (-1, -1), 1, colors.black),
                ('INNERGRID', (0, 0), (-1, -1), 0.5, colors.black),
                ('ALIGN', (0, 0), (-1, -1), 'CENTER'),
            ]))
            story.append(t_date_id)
            story.append(Spacer(1, 10))

            # Code option dynamique extrait de la base de données (ex: '203')
            code_opt_val = str(eleve.get('code_option') or '203').strip()
            option_txt = (eleve.get('option') or eleve.get('code_option') or 'LATIN-PHILO').upper()
            story.append(Paragraph(f"<b>OPTION :</b> {option_txt}", style_texte))
            story.append(Spacer(1, 6))
            story.append(Paragraph("<b>CODE OPTION</b>", style_centre))
            story.append(Spacer(1, 4))

            opt_cells = [c for c in code_opt_val.ljust(3)[:3]]
            t_code_opt = Table([opt_cells], colWidths=[25] * 3, rowHeights=[18])
            t_code_opt.setStyle(TableStyle([
                ('BOX', (0, 0), (-1, -1), 1, colors.black),
                ('INNERGRID', (0, 0), (-1, -1), 0.5, colors.black),
                ('ALIGN', (0, 0), (-1, -1), 'CENTER'),
                ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
            ]))
            story.append(t_code_opt)
            story.append(Spacer(1, 12))

            story.append(Paragraph("<b>PARCOURS SCOLAIRE</b>", style_centre))
            story.append(Spacer(1, 4))

            t_parcours = Table([[' '] * 9], colWidths=[29] * 9, rowHeights=[18])
            t_parcours.setStyle(TableStyle([
                ('BOX', (0, 0), (-1, -1), 1, colors.black),
                ('INNERGRID', (0, 0), (-1, -1), 0.5, colors.black),
                ('ALIGN', (0, 0), (-1, -1), 'CENTER'),
            ]))
            story.append(t_parcours)

            # Saut de page pour passer à l'élève suivant dans le fichier unique
            story.append(PageBreak())

        # Construction du document global avec la fonction de bordure sur chaque page
        doc.build(story, onFirstPage=ajouter_bordure, onLaterPages=ajouter_bordure)
        print(f"Livret scolaire groupé de {len(eleves_ids)} élèves généré avec succès : {output_pdf_path}")
        return True