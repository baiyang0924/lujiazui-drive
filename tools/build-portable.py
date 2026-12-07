"""Build the offline Windows distribution with Python's standard library."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import tempfile
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile, ZipInfo

PROJECT = Path(__file__).resolve().parents[1]
TREES = ('public', 'docs', 'tools', 'tests', 'artifacts/screenshots', 'artifacts/video')
ROOT_FILES = ('README.md', 'KNOWN_ISSUES.md', 'CHANGELOG.md', 'ASSET_MANIFEST.csv',
              'PROGRESS.md', 'package.json', 'start.bat', 'update-places.bat', '.env.example')
STORED = {'.webp', '.jpeg', '.jpg', '.png', '.zip', '.mp4', '.gz'}
EXCLUDE = {'.git', 'raw', 'node_modules', '__pycache__', 'user-photos'}
FIRST_READ = """上海城市漫游 {version} · Windows 离线版

1. 将整个压缩包解压到一个普通文件夹。
2. 双击 start.bat，保留启动窗口。如果没有自动打开网页，请在 Chrome 或 Edge 输入启动窗口显示的本机网址。
3. 首页点「看金杨街区高斯重建」，可环绕住宅和两座商场，在「实拍近景」中拖动观察钟楼与楼冠。点「航拍金桥商场与九街坊」可从空中辨认真实街区，点「逛金桥国际与久金广场」可步行到两家商场。点击「从肯德基金杨店出发」到金杨路 524 号，或点「走进金杨九街坊」从支巷里的 757 弄进小区。W / A / S / D 移动，拖动画面转身。按 V 打开附近实拍，按 M 打开城区地图。

地图里的「地图选点」可以点选目的地，再选「传送到街面」或「无人机俯瞰」。打开全市地图，可以在上海其他街区使用同一标记。
Windows 自带的 Windows PowerShell 可以启动游戏。若已安装 Node.js 或 Python，启动器会优先使用它们。
请使用支持 WebGL 2 且开启图形加速的浏览器。游戏内的本地三维场景、全市建筑地图和随包实拍可以离线使用。
桌面浏览器联网后可在已核实机位打开「百度在线全景」，无需密钥。手机版百度可能跳转到移动地图，请按界面提示使用桌面版网站。

玩法与键位见 README.md。数据的精度、覆盖与已知差异见 KNOWN_ISSUES.md。
署名总表见 ASSET_MANIFEST.csv。游戏页脚及各素材的署名页列出作者、来源与许可。
"""


def regular_file(path):
    return path.is_file() and not path.is_symlink() and not getattr(path.stat(), 'st_file_attributes', 0) & 0x400


def source_files():
    files = [PROJECT / name for name in ROOT_FILES]
    private_readme = PROJECT / 'public/data/user-photos/README.md'
    files.append(private_readme)
    for name in TREES:
        tree = PROJECT / name
        if not tree.is_dir():
            raise ValueError(f'Missing input directory: {tree}')
        for parent, dirs, entries in os.walk(tree, followlinks=False):
            folder = Path(parent)
            dirs[:] = [d for d in dirs if d.lower() not in EXCLUDE and not d.startswith('.')]
            for d in dirs:
                data = (folder / d).stat()
                if (folder / d).is_symlink() or getattr(data, 'st_file_attributes', 0) & 0x400:
                    raise ValueError(f'Linked input directory: {folder / d}')
            for entry in entries:
                p = folder / entry
                if entry.startswith('.') or p.suffix.lower() in {'.pem', '.pfx', '.key', '.pyc', '.pyo'}:
                    continue
                files.append(p)
    result = {}
    for p in files:
        if not regular_file(p):
            raise ValueError(f'Missing or linked input: {p}')
        name = p.relative_to(PROJECT).as_posix()
        result[name] = p
    if len({name.casefold() for name in result}) != len(files):
        raise ValueError('Duplicate filename in Windows archive')
    env = result['.env.example'].read_text(encoding='utf-8-sig').splitlines()
    if any(line.split('=', 1)[1].strip() for line in env if '=' in line and not line.lstrip().startswith('#')):
        raise ValueError('.env.example has nonempty config values')
    return result


def snapshot(files):
    return {name: (s.st_size, s.st_mtime_ns) for name, p in files.items() for s in [p.stat()]}


def entry_info(name):
    info = ZipInfo(name, (2000, 1, 1, 0, 0, 0))
    info.compress_type = ZIP_STORED if Path(name).suffix.lower() in STORED else ZIP_DEFLATED
    info.create_system = 3
    info.external_attr = 0o100644 << 16
    return info


def build(output, extract=None):
    version = json.loads((PROJECT / 'package.json').read_text(encoding='utf-8-sig'))['version']
    output = Path(output).resolve()
    if output.exists():
        raise FileExistsError(f'A package already exists: {output}')
    if extract and Path(extract).exists() and any(Path(extract).iterdir()):
        raise ValueError('Choose an empty extraction directory')
    files = source_files()
    before = snapshot(files)
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=output.parent, suffix='.part', delete=False) as tmp:
        temp = Path(tmp.name)
    try:
        with ZipFile(temp, 'w', allowZip64=True) as archive:
            for name, path in sorted(files.items()):
                with path.open('rb') as inp, archive.open(entry_info(name), 'w') as out:
                    shutil.copyfileobj(inp, out, 1024 * 1024)
            archive.writestr(entry_info('先读我.txt'), FIRST_READ.format(version=version).replace('\n', '\r\n').encode('utf-8-sig'))
        if before != snapshot(source_files()):
            raise RuntimeError('Package inputs changed during compression')
        with ZipFile(temp) as archive:
            bad = archive.testzip()
            if bad:
                raise ValueError(f'Archive integrity error: {bad}')
            names = set(archive.namelist())
            index = json.loads(archive.read('public/shanghai/data/index.json'))
            packs = {f'public/shanghai/data/packs/{name}' for name in index['packs']}
            if packs != {p for p in names if p.startswith('public/shanghai/data/packs/')}:
                raise ValueError('The Shanghai tile index and packs do not match')
            if extract:
                archive.extractall(extract)
        with temp.open('rb') as stream:
            checksum = hashlib.sha256()
            for block in iter(lambda: stream.read(1024 * 1024), b''):
                checksum.update(block)
        # Exclusive creation also protects an existing release if two builds finish simultaneously.
        if os.name == 'nt':
            temp.rename(output)
        else:
            os.link(temp, output)
        return dict(version=version, path=str(output), bytes=output.stat().st_size,
                    sha256=checksum.hexdigest(), files=len(names), tilePacks=len(packs))
    finally:
        temp.unlink(missing_ok=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path, help='new ZIP file')
    parser.add_argument('--extract', type=Path, help='also verify and unpack to this empty directory')
    args = parser.parse_args()
    print(json.dumps(build(args.output, args.extract), ensure_ascii=False, indent=2))
