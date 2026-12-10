import io
import zipfile

import pytest

from traduzlibra_ml import minds
from traduzlibra_ml.minds import Inventory, RangeFile, Video, extract_videos, list_zip, parse_video


def test_reconhece_o_nome_do_video():
    v = parse_video("Sinalizador07/Canon/01AcontecerSinalizador07-3.mp4", 123)
    assert v == Video("Sinalizador07/Canon/01AcontecerSinalizador07-3.mp4", 7, 1, 3, "Acontecer", 123)
    assert v.sign == "Acontecer"


@pytest.mark.parametrize(
    "path",
    [
        "__MACOSX/Sinalizador07/Canon/._01AcontecerSinalizador07-1.mp4",
        "Sinalizador07/Canon/._01AcontecerSinalizador07-1.mp4",
        "Sinalizador07/.DS_Store",
        "Sinalizador07/Canon/",
        "Sinalizador07/Canon/21ExtraSinalizador07-1.mp4",
    ],
)
def test_ignora_o_que_nao_e_video_da_base(path):
    assert parse_video(path) is None


def _videos(grid: dict[tuple[int, int], int]) -> list[Video]:
    return [
        Video(f"{p}/{s:02d}x-{t}.mp4", p, s, t, minds.SIGNS[s - 1])
        for (p, s), n in grid.items()
        for t in range(1, n + 1)
    ]


def test_inventario_acha_faltas_e_extras():
    grid = {(p, s): 5 for p in minds.SIGNERS for s in range(1, 21)}
    del grid[(3, 2)]
    grid[(7, 9)] = 7
    inv = Inventory(_videos(grid))
    assert inv.missing() == [(3, "Aluno")]
    assert inv.extra() == [(7, "Barulho", 2)]
    assert len(inv.videos) == 12 * 20 * 5 - 5 + 2
    assert "| 03 | 95 | Aluno | — |" in inv.to_markdown()


def test_nome_com_acento_ou_sem_bate_com_o_sinal():
    ok = Video("a", 1, 15, 1, "Maca")
    also_ok = Video("b", 1, 4, 1, "AMERICA")
    wrong = Video("c", 1, 1, 1, "Aluno")
    assert Inventory([ok, also_ok, wrong]).name_mismatches() == [wrong]


def _zip_bytes() -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("Sinalizador01/.DS_Store", b"x")
        z.writestr("Sinalizador01/Canon/01AcontecerSinalizador01-1.mp4", b"video-1")
        z.writestr("__MACOSX/Sinalizador01/Canon/._01AcontecerSinalizador01-1.mp4", b"lixo")
        z.writestr("Sinalizador01/Canon/20VontadeSinalizador01-5.mp4", b"video-2!")
    return buf.getvalue()


def test_le_o_indice_do_zip_por_faixas():
    data = _zip_bytes()
    f = RangeFile(lambda start, end: data[start : end + 1], len(data))
    videos = list_zip(io.BufferedReader(f, 64))
    assert [(v.signer, v.sign, v.take, v.size) for v in videos] == [
        (1, "Acontecer", 1, 7),
        (1, "Vontade", 5, 8),
    ]
    assert f.requests > 0


def test_extrai_so_os_videos(tmp_path):
    zip_path = tmp_path / "Sinalizador01.zip"
    zip_path.write_bytes(_zip_bytes())
    dest = tmp_path / "videos"
    videos = extract_videos(zip_path, dest)
    files = sorted(p.relative_to(dest).as_posix() for p in dest.rglob("*") if p.is_file())
    assert files == [
        "Sinalizador01/Canon/01AcontecerSinalizador01-1.mp4",
        "Sinalizador01/Canon/20VontadeSinalizador01-5.mp4",
    ]
    assert len(videos) == 2
    assert minds.list_local(dest) == videos


def test_md5(tmp_path):
    f = tmp_path / "a.bin"
    f.write_bytes(b"abc")
    assert minds.md5sum(f) == "900150983cd24fb0d6963f7d28e17f72"


def test_manifesto_tem_as_12_pessoas_e_64_8_gb():
    assert sorted(minds.MANIFEST) == list(range(1, 13))
    assert round(sum(size for size, _ in minds.MANIFEST.values()) / 1e9, 1) == 64.8


def test_zip_baixado_pelo_navegador_e_conferido_sem_rede(tmp_path, monkeypatch):
    data = _zip_bytes()
    import hashlib

    monkeypatch.setitem(minds.MANIFEST, 1, (len(data), hashlib.md5(data).hexdigest()))
    monkeypatch.setattr(minds.urllib.request, "urlopen", lambda *a, **k: pytest.fail("não devia baixar"))
    (tmp_path / "Sinalizador01.zip").write_bytes(data)
    assert minds.download_zip(1, tmp_path) == tmp_path / "Sinalizador01.zip"


@pytest.mark.parametrize("corrupt", [lambda d: d[:-1], lambda d: d[:-1] + b"?"])
def test_zip_incompleto_ou_corrompido_e_recusado(tmp_path, monkeypatch, corrupt):
    data = _zip_bytes()
    import hashlib

    monkeypatch.setitem(minds.MANIFEST, 1, (len(data), hashlib.md5(data).hexdigest()))
    (tmp_path / "Sinalizador01.zip").write_bytes(corrupt(data))
    with pytest.raises(OSError):
        minds.verify_zip(1, tmp_path / "Sinalizador01.zip")


def test_corrige_posicoes_de_zip_do_macos_acima_de_4_gib(tmp_path):
    zip_path = tmp_path / "Sinalizador01.zip"
    zip_path.write_bytes(_zip_bytes())
    with zipfile.ZipFile(zip_path) as z:
        original = [i.header_offset for i in z.infolist()]
        for info in z.infolist():  # o que o zipfile faz com o índice truncado do macOS
            info.header_offset += 2**32
        assert minds.fix_header_offsets(z) == len(original)
        assert [i.header_offset for i in z.infolist()] == original
        assert z.read("Sinalizador01/Canon/01AcontecerSinalizador01-1.mp4") == b"video-1"


def test_zip_normal_fica_como_esta(tmp_path):
    zip_path = tmp_path / "Sinalizador01.zip"
    zip_path.write_bytes(_zip_bytes())
    with zipfile.ZipFile(zip_path) as z:
        assert minds.fix_header_offsets(z) == 0
