from nicegui import app, ui
from config import PROJECT_ROOT
from ui_common import page_shell

VIEWER_DIR = PROJECT_ROOT / 'src' / 'tools' / 'threejs_orientation_viewer'
app.add_static_files('/viewer3d', str(VIEWER_DIR))


@ui.page('/viewer-3d')
def viewer_3d_page() -> None:
    page_shell('3D prikaz')

    with ui.column().classes('w-full p-5 gap-4'):
        ui.label('3D prikaz poti').classes('page-title')
        ui.element('iframe').props('src="/viewer3d/index.html"').style(
            'width: 100%; height: 75vh; border: 0; border-radius: 10px;'
        )