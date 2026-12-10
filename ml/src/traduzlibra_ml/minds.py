"""MINDS-Libras: manifesto, inventário e download (ADR-0009, issue #26).

Registro oficial: https://zenodo.org/records/2667329 (DOI 10.5281/zenodo.2667329), CC BY 4.0.
São 12 zips, um por pessoa (64,8 GB). Nada disto entra no git: tudo vai para ``ml/data/minds-libras``.

Uso::

    uv run python -m traduzlibra_ml.minds conferir            # manifesto fixado == Zenodo?
    uv run python -m traduzlibra_ml.minds inventario --remoto # lê só o índice dos zips (poucos KB)
    uv run python -m traduzlibra_ml.minds baixar --pessoas 7  # baixa, confere o MD5 e extrai
"""

from __future__ import annotations

import argparse
import hashlib
import io
import json
import re
import shutil
import sys
import urllib.request
import zipfile
from collections import Counter
from collections.abc import Callable, Iterable
from dataclasses import dataclass
from pathlib import Path

from .paths import DATA_DIR

RECORD_ID = 2667329
DOI = "10.5281/zenodo.2667329"
RECORD_URL = f"https://zenodo.org/records/{RECORD_ID}"
API_URL = f"https://zenodo.org/api/records/{RECORD_ID}"
LICENSE = "cc-by-4.0"
CITATION = (
    "Almeida, S. G. M.; Rezende, T. M.; Almeida, G. T. B.; Toffolo, A. C. R.; Guimarães, F. G. "
    "MINDS-Libras Dataset. Zenodo, 2019. https://doi.org/10.5281/zenodo.2667329"
)
DATASET_DIR = DATA_DIR / "minds-libras"

# Os 20 sinais, na ordem do prefixo numérico dos arquivos (01 a 20).
SIGNS = (
    "Acontecer",
    "Aluno",
    "Amarelo",
    "América",
    "Aproveitar",
    "Bala",
    "Banco",
    "Banheiro",
    "Barulho",
    "Cinco",
    "Conhecer",
    "Espelho",
    "Esquina",
    "Filho",
    "Maçã",
    "Medo",
    "Ruim",
    "Sapo",
    "Vacina",
    "Vontade",
)
SIGNERS = tuple(range(1, 13))
TAKES_PER_SIGN = 5

# Tamanho e MD5 de cada zip, copiados da API do Zenodo em 2026-12-10. ``conferir`` compara de novo.
MANIFEST: dict[int, tuple[int, str]] = {
    1: (4430252522, "0259b309d2d5472f20d9842547d94a8c"),
    2: (4667467406, "e2b8673264ba7fca4cfc071654a099e8"),
    3: (3709525923, "18996a6bdc404e98a854bfd8a39d0268"),
    4: (5140642550, "f244c4b3fbc99854b84d3e1c166c9361"),
    5: (5557231873, "0382984d3bd6b04d1120aebc3e6d637b"),
    6: (6534136045, "d530e828ab775046f9e1d0938525ab3f"),
    7: (2531938069, "8e885f5cb6823744a583f206e4d2051c"),
    8: (5190006794, "635bd029bb1fd59a2a787b8b35e7645a"),
    9: (5593529653, "07012d697449efccf53783fcc4394a95"),
    10: (4676002860, "d6012f3e49e95d0cef7f6ec888743baa"),
    11: (8390328884, "a4653a029f7d4ea90ca4745d8390e133"),
    12: (8373369418, "fff0716f21025cf8a3739c7e61d70db8"),
}


def zip_name(signer: int) -> str:
    return f"Sinalizador{signer:02d}.zip"


def zip_url(signer: int) -> str:
    return f"{API_URL}/files/{zip_name(signer)}/content"


# --- nomes dos vídeos -------------------------------------------------------------------------

_VIDEO_RE = re.compile(
    r"(?:^|/)(?P<index>\d{2})(?P<name>[^/]+?)Sinalizador(?P<signer>\d{2})-(?P<take>\d+)\.mp4$",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class Video:
    path: str
    signer: int
    sign_index: int
    take: int
    name_in_file: str
    size: int = 0

    @property
    def sign(self) -> str:
        return SIGNS[self.sign_index - 1]


def parse_video(path: str, size: int = 0) -> Video | None:
    """Reconhece ``.../01AcontecerSinalizador07-1.mp4``; ignora ``__MACOSX`` e arquivos ``._``."""
    if "__MACOSX/" in path or path.rsplit("/", 1)[-1].startswith("._"):
        return None
    m = _VIDEO_RE.search(path)
    if not m:
        return None
    index = int(m["index"])
    if not 1 <= index <= len(SIGNS):
        return None
    return Video(path, int(m["signer"]), index, int(m["take"]), m["name"], size)


# --- leitura de zips remotos por requisições parciais ------------------------------------------

Fetch = Callable[[int, int], bytes]  # (início, fim inclusivo) -> bytes


def http_fetch(url: str) -> tuple[Fetch, int]:
    """Devolve uma função de leitura por faixa e o tamanho total do arquivo."""

    def fetch(start: int, end: int) -> bytes:
        req = urllib.request.Request(url, headers={"Range": f"bytes={start}-{end}"})
        with urllib.request.urlopen(req, timeout=60) as r:  # noqa: S310 (URL do Zenodo)
            if r.status != 206:
                raise OSError(f"o servidor não aceitou leitura parcial ({r.status})")
            return r.read()

    head = urllib.request.Request(url, headers={"Range": "bytes=0-0"})
    with urllib.request.urlopen(head, timeout=60) as r:  # noqa: S310
        total = int(r.headers["Content-Range"].rsplit("/", 1)[1])
    return fetch, total


class RangeFile(io.RawIOBase):
    """Arquivo só de leitura que busca cada trecho sob demanda. Basta para ``zipfile`` ler o índice."""

    def __init__(self, fetch: Fetch, size: int) -> None:
        self._fetch = fetch
        self._size = size
        self._pos = 0
        self.requests = 0

    def readable(self) -> bool:
        return True

    def seekable(self) -> bool:
        return True

    def tell(self) -> int:
        return self._pos

    def seek(self, offset: int, whence: int = io.SEEK_SET) -> int:
        base = {io.SEEK_SET: 0, io.SEEK_CUR: self._pos, io.SEEK_END: self._size}[whence]
        self._pos = max(0, base + offset)
        return self._pos

    def readinto(self, buffer) -> int:  # type: ignore[override]
        end = min(self._size, self._pos + len(buffer))
        if end <= self._pos:
            return 0
        data = self._fetch(self._pos, end - 1)
        self.requests += 1
        buffer[: len(data)] = data
        self._pos += len(data)
        return len(data)


def list_zip(file: io.IOBase) -> list[Video]:
    with zipfile.ZipFile(file) as z:
        return [v for i in z.infolist() if (v := parse_video(i.filename, i.file_size))]


def list_remote(signer: int) -> list[Video]:
    fetch, size = http_fetch(zip_url(signer))
    return list_zip(io.BufferedReader(RangeFile(fetch, size), 1 << 16))


def list_local(root: Path = DATASET_DIR / "videos") -> list[Video]:
    return [
        v
        for p in sorted(root.rglob("*.mp4"))
        if (v := parse_video(p.relative_to(root).as_posix(), p.stat().st_size))
    ]


# --- inventário --------------------------------------------------------------------------------


@dataclass
class Inventory:
    videos: list[Video]

    def per_signer(self) -> Counter[int]:
        return Counter(v.signer for v in self.videos)

    def per_sign(self) -> Counter[str]:
        return Counter(v.sign for v in self.videos)

    def grid(self) -> dict[tuple[int, int], int]:
        """Vídeos por (pessoa, sinal)."""
        return Counter((v.signer, v.sign_index) for v in self.videos)

    def missing(self) -> list[tuple[int, str]]:
        g = self.grid()
        return [(p, SIGNS[s - 1]) for p in SIGNERS for s in range(1, 21) if g.get((p, s), 0) == 0]

    def extra(self) -> list[tuple[int, str, int]]:
        g = self.grid()
        return [
            (p, SIGNS[s - 1], n - TAKES_PER_SIGN) for (p, s), n in sorted(g.items()) if n > TAKES_PER_SIGN
        ]

    def name_mismatches(self) -> list[Video]:
        """Arquivos cujo nome não bate com o sinal do prefixo (comparação sem acento e sem caixa)."""

        def norm(s: str) -> str:
            return s.lower().translate(str.maketrans("áâãàéêíóôõúç", "aaaaeeiooouc"))

        return [v for v in self.videos if norm(v.name_in_file) != norm(v.sign)]

    def to_markdown(self) -> str:
        per_signer = self.per_signer()
        per_sign = self.per_sign()
        total_size = sum(v.size for v in self.videos)
        lines = [
            f"**{len(self.videos)} vídeos**, {len(per_signer)} pessoas, {len(per_sign)} sinais, "
            f"{total_size / 1e9:.1f} GB de vídeo.",
            "",
            "| Pessoa | Vídeos | Sinais faltando | Repetições extras |",
            "| --- | --- | --- | --- |",
        ]
        missing, extra = self.missing(), self.extra()
        for p in SIGNERS:
            miss = ", ".join(s for q, s in missing if q == p) or "—"
            ext = ", ".join(f"{s} (+{n})" for q, s, n in extra if q == p) or "—"
            lines.append(f"| {p:02d} | {per_signer.get(p, 0)} | {miss} | {ext} |")
        lines += ["", "| Sinal | Vídeos | Pessoas |", "| --- | --- | --- |"]
        g = self.grid()
        for i, s in enumerate(SIGNS, 1):
            people = sum(1 for p in SIGNERS if g.get((p, i), 0))
            lines.append(f"| {i:02d} {s} | {per_sign.get(s, 0)} | {people} |")
        bad = self.name_mismatches()
        if bad:
            lines += ["", "Nomes de arquivo que não batem com o número do sinal:", ""]
            lines += [f"- `{v.path}` (prefixo {v.sign_index:02d} = {v.sign})" for v in bad]
        return "\n".join(lines)


# --- download ----------------------------------------------------------------------------------


def md5sum(path: Path, chunk: int = 1 << 20) -> str:
    digest = hashlib.md5(usedforsecurity=False)
    with path.open("rb") as f:
        while block := f.read(chunk):
            digest.update(block)
    return digest.hexdigest()


def verify_zip(signer: int, path: Path) -> None:
    """Confere tamanho e MD5 de um zip já baixado (pelo script ou pelo navegador)."""
    size, md5 = MANIFEST[signer]
    if path.stat().st_size != size:
        raise OSError(f"{path.name}: tamanho {path.stat().st_size}, esperado {size}. Download incompleto?")
    got = md5sum(path)
    if got != md5:
        raise OSError(f"{path.name}: MD5 {got}, esperado {md5}. Baixe este arquivo de novo.")


def download_zip(signer: int, dest: Path, progress: bool = True) -> Path:
    """Baixa um zip com retomada (``.part``) e confere tamanho e MD5 do manifesto.

    Se o zip completo já estiver em ``dest`` (por exemplo, baixado pelo navegador), só confere.
    """
    size, md5 = MANIFEST[signer]
    dest.mkdir(parents=True, exist_ok=True)
    target = dest / zip_name(signer)
    if target.exists():
        verify_zip(signer, target)
        return target
    part = target.with_suffix(".zip.part")
    start = part.stat().st_size if part.exists() else 0
    req = urllib.request.Request(zip_url(signer), headers={"Range": f"bytes={start}-"} if start else {})
    with urllib.request.urlopen(req, timeout=120) as r, part.open("ab" if start else "wb") as out:  # noqa: S310
        if start and r.status != 206:
            raise OSError("o servidor não retomou o download")
        done = start
        while block := r.read(1 << 22):
            out.write(block)
            done += len(block)
            if progress:
                print(f"\r  {zip_name(signer)}: {done / 1e9:.2f} / {size / 1e9:.2f} GB", end="", flush=True)
    if progress:
        print()
    if part.stat().st_size != size:
        raise OSError(f"{part.name}: tamanho {part.stat().st_size}, esperado {size}")
    got = md5sum(part)
    if got != md5:
        part.unlink()
        raise OSError(f"{zip_name(signer)}: MD5 {got}, esperado {md5}. Arquivo apagado; rode de novo.")
    part.replace(target)
    return target


_LOCAL_HEADER = b"PK\x03\x04"


def fix_header_offsets(z: zipfile.ZipFile) -> int:
    """Corrige posições erradas em zips acima de 4 GiB criados no macOS (sem ZIP64).

    O zip grava a posição do índice truncada em 32 bits. O ``zipfile`` interpreta a diferença
    como dados antes do zip e soma 4 GiB a todas as entradas, o que erra as que estão abaixo
    de 4 GiB. Para cada entrada, testa a posição registrada e as com múltiplos de 4 GiB a
    menos, e aceita a que tem cabeçalho local com o mesmo nome. Devolve quantas corrigiu.
    """
    fp = z.fp
    assert fp is not None
    fixed = 0
    for info in z.infolist():
        name = info.orig_filename.encode("utf-8" if info.flag_bits & 0x800 else "cp437")
        for k in range(0, info.header_offset // 2**32 + 1):
            offset = info.header_offset - k * 2**32
            fp.seek(offset)
            header = fp.read(30)
            if len(header) < 30 or header[:4] != _LOCAL_HEADER:
                continue
            name_len = int.from_bytes(header[26:28], "little")
            if fp.read(name_len) == name:
                if k:
                    info.header_offset = offset
                    fixed += 1
                break
        else:
            raise zipfile.BadZipFile(f"cabeçalho de {info.filename} não encontrado")
    if fixed:
        # O zipfile (3.12+) guarda onde cada entrada termina para detectar sobreposição; recalcula.
        ordered = sorted(z.infolist(), key=lambda i: i.header_offset)
        ends = [i.header_offset for i in ordered[1:]] + [z.start_dir]
        for info, end in zip(ordered, ends, strict=True):
            if hasattr(info, "_end_offset"):
                info._end_offset = end
    return fixed


def extract_videos(zip_path: Path, dest: Path) -> list[Video]:
    """Extrai só os vídeos reconhecidos, sem ``__MACOSX`` nem ``.DS_Store``."""
    out: list[Video] = []
    with zipfile.ZipFile(zip_path) as z:
        fix_header_offsets(z)
        for info in z.infolist():
            video = parse_video(info.filename, info.file_size)
            if not video:
                continue
            target = dest.joinpath(*Path(info.filename).parts)
            if not target.resolve().is_relative_to(dest.resolve()):
                raise OSError(f"caminho fora da pasta de destino: {info.filename}")
            if not (target.exists() and target.stat().st_size == info.file_size):
                target.parent.mkdir(parents=True, exist_ok=True)
                with z.open(info) as src, target.open("wb") as dst:
                    shutil.copyfileobj(src, dst, 1 << 22)
            out.append(video)
    return out


# --- linha de comando --------------------------------------------------------------------------


def _check_manifest() -> int:
    with urllib.request.urlopen(API_URL, timeout=60) as r:  # noqa: S310
        record = json.load(r)
    license_id = (record["metadata"].get("license") or {}).get("id")
    remote = {f["key"]: (f["size"], f["checksum"].removeprefix("md5:")) for f in record["files"]}
    pinned = {zip_name(p): v for p, v in MANIFEST.items()}
    ok = license_id == LICENSE and remote == pinned
    print(f"licença no Zenodo: {license_id} (esperado {LICENSE})")
    same = "iguais" if remote == pinned else "DIFERENTES"
    print(f"arquivos: {len(remote)} no Zenodo, {len(pinned)} no manifesto, {same}")
    return 0 if ok else 1


def _parse_signers(text: str | None) -> list[int]:
    if not text:
        return list(SIGNERS)
    signers = [int(x) for x in text.split(",")]
    unknown = [p for p in signers if p not in MANIFEST]
    if unknown:
        raise SystemExit(f"pessoas desconhecidas: {unknown} (vão de 1 a 12)")
    return signers


def main(argv: Iterable[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="traduzlibra_ml.minds", description=__doc__.split("\n")[0])
    sub = parser.add_subparsers(dest="cmd", required=True)
    sub.add_parser("conferir", help="compara licença, tamanhos e MD5 com o Zenodo")
    inv = sub.add_parser("inventario", help="conta vídeos por pessoa e por sinal")
    inv.add_argument("--remoto", action="store_true", help="lê só o índice dos zips no Zenodo")
    inv.add_argument("--saida", type=Path, help="grava o inventário em Markdown neste arquivo")
    dl = sub.add_parser("baixar", help="baixa, confere o MD5 e extrai os vídeos")
    dl.add_argument("--pessoas", help="ex.: 7 ou 1,2,3 (padrão: todas)")
    dl.add_argument("--manter-zip", action="store_true", help="não apaga o zip depois de extrair")
    dl.add_argument("--destino", type=Path, default=DATASET_DIR)
    dl.add_argument(
        "--zips", type=Path, help="pasta com os zips já baixados (ex.: pelo navegador); não baixa nem apaga"
    )
    args = parser.parse_args(list(argv) if argv is not None else None)

    if args.cmd == "conferir":
        return _check_manifest()

    if args.cmd == "inventario":
        if args.remoto:
            videos = []
            for p in SIGNERS:
                found = list_remote(p)
                print(f"  {zip_name(p)}: {len(found)} vídeos", file=sys.stderr)
                videos += found
        else:
            videos = list_local()
        text = Inventory(videos).to_markdown()
        if args.saida:
            args.saida.write_text(text + "\n", encoding="utf-8")
        print(text)
        return 0

    for p in _parse_signers(args.pessoas):
        if args.zips:
            # Zips que a pessoa baixou por conta própria: só confere, e nunca apaga.
            zip_path = args.zips / zip_name(p)
            verify_zip(p, zip_path)
        else:
            zip_path = download_zip(p, args.destino / "zips")
        videos = extract_videos(zip_path, args.destino / "videos")
        print(f"  {zip_name(p)}: MD5 ok, {len(videos)} vídeos extraídos", flush=True)
        if not (args.zips or args.manter_zip):
            zip_path.unlink()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
