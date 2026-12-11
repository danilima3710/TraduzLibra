import numpy as np
import torch

from traduzlibra_ml.export import contract, decoder_config, export_onnx, label_ids, onnx_probs
from traduzlibra_ml.normalize import FEATURES
from traduzlibra_ml.temporal import LABELS, WINDOW, SignNet


def test_contract_matches_model_and_credits_dataset():
    meta = {"threshold": 0.85, "decoder": {"smoothing_windows": 1, "min_consecutive": 2}}
    c = contract("2026.12.1", meta)
    assert c["schemaVersion"] == 1
    assert c["input"]["featureCount"] == FEATURES
    assert c["input"]["windowFrames"] == WINDOW
    assert c["labels"] == label_ids() and len(c["labels"]) == len(LABELS)
    assert c["labels"][0] == c["output"]["noneLabel"] == "NENHUM"
    assert c["labelsPt"]["MAÇÃ"] == "maçã" and "NENHUM" not in c["labelsPt"]
    assert c["decoder"] == {"smoothingWindows": 1, "minConsecutive": 2, "threshold": 0.85}
    assert c["credits"]["doi"] == "10.5281/zenodo.2667329"
    assert c["credits"]["license"] == "CC-BY-4.0"


def test_onnx_gives_the_same_probabilities_as_pytorch(tmp_path):
    torch.manual_seed(0)
    model = SignNet().eval()
    path = tmp_path / "model.onnx"
    export_onnx(model, path)
    windows = np.random.default_rng(0).normal(size=(3, WINDOW, FEATURES)).astype(np.float32)
    with torch.no_grad():
        expected = torch.softmax(model(torch.from_numpy(windows)), dim=-1).numpy()
    got = onnx_probs(path, windows)
    assert got.shape == (3, len(LABELS))
    np.testing.assert_allclose(got, expected, atol=1e-5)
    np.testing.assert_allclose(got.sum(axis=1), 1, atol=1e-5)


def test_old_checkpoints_keep_their_decoder():
    # 2026.12.0 foi calibrado com média de 3 janelas e não gravava o decodificador.
    assert decoder_config({"threshold": 0.85}).smoothing_windows == 3
    assert (
        decoder_config(
            {"threshold": 0.85, "decoder": {"smoothing_windows": 1, "min_consecutive": 2}}
        ).smoothing_windows
        == 1
    )
