import numpy as np
import torch

from traduzlibra_ml.export import contract, export_onnx, label_ids, onnx_probs
from traduzlibra_ml.normalize import FEATURES
from traduzlibra_ml.temporal import LABELS, WINDOW, SignNet


def test_contract_matches_model_and_credits_dataset():
    c = contract("2026.12.0", {"threshold": 0.85})
    assert c["schemaVersion"] == 1
    assert c["input"]["featureCount"] == FEATURES
    assert c["input"]["windowFrames"] == WINDOW
    assert c["labels"] == label_ids() and len(c["labels"]) == len(LABELS)
    assert c["labels"][0] == c["output"]["noneLabel"] == "NENHUM"
    assert c["labelsPt"]["MAÇÃ"] == "maçã" and "NENHUM" not in c["labelsPt"]
    assert c["decoder"]["threshold"] == 0.85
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
