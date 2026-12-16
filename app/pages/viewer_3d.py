from pathlib import Path

from nicegui import app, ui

from ui_common import dist_zone, hover_tts, page_shell #extra

from mqtt_client import sim

POT_SKOK_RESET = 5.0   # m; večji skok med pozama pomeni, da se je posnetek začel znova

# slog naslovov v karticah
NASLOV = 'text-sm text-gray-400 uppercase tracking-wide'

# mapa z viewerjem iz veje mqtt
MAPA_VIEWER = Path(__file__).resolve().parents[2] / 'src' / 'tools' / 'threejs_orientation_viewer'
app.add_static_files('/viewer', MAPA_VIEWER)


@ui.page('/3d')
def viewer_3d_page() -> None:
    page_shell('3D prikaz')

    def kamera(nacin: str) -> None:
        ui.run_javascript(
            "document.querySelector('iframe').contentWindow."
            f"postMessage({{tip: 'kamera', nacin: '{nacin}'}}, '*')"
        )

    with ui.column().classes('w-full p-5 gap-4'):
        ui.label('3D prikaz poti').classes('page-title')

        with ui.row().classes('w-full gap-4 no-wrap items-start'):
            # levo: viewer
            with ui.column().classes('metric-card gap-3').style('flex: 1; min-width: 0'):
                ui.label('Three.js viewer').classes(NASLOV)
                # viewer teče v iframe, vendar je del strani (enak okvir kot ostale kartice)
                ui.element('iframe').props('src=/viewer/index.html').style(
                    'width:100%; height:70vh; border:none; border-radius:8px')

            # desno: stranski panel
            with ui.column().classes('gap-4').style('width: 340px; flex-shrink: 0'):
                # 1. ToF napoved (simulacija)
                with ui.column().classes('metric-card w-full gap-2'):
                    ui.label('ToF napoved (simulacija)').classes(NASLOV)
                    tof_razred = ui.label('-').classes('metric-val')
                    tof_razdalja = ui.label('-').classes('text-lg')
                    tof_cona = ui.label('').classes('text-sm px-2 py-1 rounded')

                # 2. Kamera (simulacija)
                with ui.column().classes('metric-card w-full gap-2'):
                    ui.label('Kamera YOLO (simulacija)').classes(NASLOV)
                    cas_kamere = ui.label('Čas: - ms').classes('text-lg')
                    zaznave = ui.column().classes('w-full gap-1')

                # 3. Pozicija in orientacija osebe
                with ui.column().classes('metric-card w-full gap-2'):
                    ui.label('Oseba').classes(NASLOV)
                    poza_pozicija = ui.label('x: -   y: -')
                    poza_yaw = ui.label('Yaw: -')
                    poza_pot = ui.label('Pot: -')

                # 4. Gumbi za spreminjanje pogleda kamere
                with ui.column().classes('metric-card w-full gap-2'):
                    ui.label('Kamera').classes(NASLOV)
                    with ui.row().classes('w-full gap-2'):
                        b = ui.button('Prosto', icon='threesixty', on_click=lambda: kamera('prosto'))
                        b.style('background-color: #6b006b !important; color: white !important')
                        hover_tts(b, 'Prosti pogled.')
                        b = ui.button('Zgoraj', icon='map', on_click=lambda: kamera('zgoraj'))
                        b.style('background-color: #6b006b !important; color: white !important')
                        hover_tts(b, 'Pogled od zgoraj.')
                        b = ui.button('Sledi', icon='directions_walk', on_click=lambda: kamera('sledi'))
                        b.style('background-color: #6b006b !important; color: white !important')
                        hover_tts(b, 'Kamera sledi osebi.')

    # poza osebe prihaja iz viewerja (MQTT teče v brskalniku)
    poza = {'x': None, 'y': None, 'yaw': None, 'pot': 0.0, 'i': None}

    def ob_pozi(e) -> None:
        nova = e.args
        indeks = nova.get('i')
        # nov krog posnetka: indeks se vrne nazaj (če ga viewer pošilja) ali pa je velik skok
        nov_krog = indeks is not None and poza['i'] is not None and indeks < poza['i']

        if poza['x'] is not None and not nov_krog:
            korak = ((nova['x'] - poza['x']) ** 2 + (nova['y'] - poza['y']) ** 2) ** 0.5
            if korak > POT_SKOK_RESET:
                poza['pot'] = 0.0
            else:
                poza['pot'] += korak
        elif nov_krog:
            poza['pot'] = 0.0

        poza.update(x=nova['x'], y=nova['y'], yaw=nova.get('yaw'), i=indeks)

    ui.on('poza', ob_pozi)
    ui.run_javascript("""
        window.addEventListener('message', (d) => {
            if (d.data && d.data.tip === 'poza') emitEvent('poza', d.data);
        });
    """)

    def osvezi() -> None:
        # 1. ToF (simulacija)
        tof = sim['tof']
        razred = tof.get('razred')
        razdalja = tof.get('razdalja')
        tof_razred.set_text(str(razred) if razred else '-')
        if razdalja is not None and razdalja >= 0:
            tof_razdalja.set_text(f'Razdalja: {razdalja:.2f} m')
            besedilo, razred_cone = dist_zone(razdalja)
        else:
            tof_razdalja.set_text('Razdalja: -')
            besedilo, razred_cone = dist_zone(-1)
        tof_cona.set_text(besedilo)
        tof_cona.classes(replace=f'text-sm px-2 py-1 rounded {razred_cone}')

        # 2. Kamera (simulacija)
        kamera = sim['camera']
        ms = kamera.get('inference_ms', 0)
        cas_kamere.set_text(f'Čas: {ms:.0f} ms' if ms > 0 else 'Čas: - ms')
        detekcije = kamera.get('detections', [])
        zaznave.clear()
        with zaznave:
            if not detekcije:
                ui.label('Ni zaznav.').classes('text-sm text-gray-500')
            for z in detekcije[:5]:
                with ui.row().classes('items-center justify-between w-full'):
                    ui.label(z.get('text', z['label']))
                    ui.label(f"{int(z['conf'] * 100)}%").classes('text-sm text-gray-500')

        # 3. Oseba
        if poza['x'] is not None:
            poza_pozicija.set_text(f"x: {poza['x']:.2f}   y: {poza['y']:.2f}")
            poza_yaw.set_text(f"Yaw: {poza['yaw']:.0f}°" if poza['yaw'] is not None else 'Yaw: -')
            poza_pot.set_text(f"Pot: {poza['pot']:.1f} m")

    ui.timer(0.5, osvezi)