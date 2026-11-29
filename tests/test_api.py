import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from backend.main import create_app
from backend.settings import Settings


@pytest.fixture
def client(tmp_path, bundle):
    settings = Settings(database=f"sqlite:///{tmp_path / 'api.sqlite'}", admin_token="test-admin", prime_rows=0)
    with TestClient(create_app(settings=settings, artifacts=bundle)) as test:
        yield test


@pytest.fixture
def example(client):
    return client.get("/api/dataset/examples").json()[0]["features"]


def test_health_models_and_read_only_exports(client):
    assert client.get("/api/health").json()["status"] == "operational"
    assert client.get("/api/models/active").json()["registry_version"] == "1"
    for route in ("models", "evaluation", "experiments", "dataset/insights"):
        assert client.get(f"/api/{route}").status_code == 200


def test_single_prediction_and_database(client, example):
    response = client.post("/api/predict", json=example)
    assert response.status_code == 200, response.text
    row = response.json()
    assert 0 <= row["probability"] <= 1
    assert row["latency_ms"] > 0 and row["label"] is None
    history = client.get("/api/transactions", params={"q": row["id"][-7:], "source": "manual"}).json()
    assert history["items"][0]["id"] == row["id"]
    assert client.get("/api/metrics").json()["processed"] == 1


def test_batch_validation_is_atomic(client, example):
    invalid = client.post("/api/predict/batch", json={"transactions": [example, {}]})
    assert invalid.status_code == 422
    assert client.get("/api/transactions").json()["total"] == 0
    response = client.post("/api/predict/batch", json={"transactions": [example, example]})
    assert response.status_code == 200
    rows = response.json()["items"]
    assert len(rows) == 2 and rows[0]["id"] != rows[1]["id"]
    assert rows[0]["probability"] == rows[1]["probability"]


@pytest.mark.parametrize("extra", [{"Amount": -2}, {"Time": "20"}, {"card_number": 1234}])
def test_invalid_input(client, example, extra):
    response = client.post("/api/predict", json={**example, **extra})
    assert response.status_code == 422
    assert response.json()["error"]["fields"]


def test_body_cap_and_structured_errors(client):
    response = client.post("/api/predict", content=b"x" * (256 * 1024 + 1))
    assert response.status_code == 413
    assert response.json()["error"]["code"] == "body_too_large"
    missing = client.post("/api/predict", json={})
    assert missing.status_code == 422
    assert client.get("/api/metrics").json()["missing_feature_request_rate"] == 1
    assert client.get("/api/nonexistent").status_code == 404


def test_threshold_simulation_is_validation_only(client):
    response = client.post("/api/threshold/simulate", json={"threshold": 0, "manual_review": 0})
    assert response.status_code == 200
    current = response.json()["current"]
    assert current["recall"] == 1
    assert current["fn"] == 0
    assert response.json()["split"] == "validation"


def test_explain_and_export(client, example):
    response = client.post("/api/explain", json=example)
    assert response.status_code == 200
    assert response.json()["contributions"][0]["feature"]
    export = client.get("/api/monitoring?export=true")
    assert export.status_code == 200
    assert "attachment" in export.headers["content-disposition"]


def test_admin_authorization(client):
    assert client.post("/api/admin/prune").status_code == 403
    assert client.post("/api/admin/prune", headers={"Authorization": "Bearer test-admin"}).json() == {"ok": True}
    assert "/api/admin/prune" not in client.get("/openapi.json").json()["paths"]


def test_websocket_replay_and_controls(client):
    session = client.post("/api/stream/session").json()
    assert client.post("/api/stream/start", json={"speed": 20}).status_code == 401
    headers = {"X-Replay-ID": session["id"], "X-Replay-Token": session["token"]}
    protocols = ["fraudlens", session["id"], session["token"]]
    with client.websocket_connect("/ws/transactions", subprotocols=protocols) as socket:
        assert socket.receive_json()["type"] == "stream"
        assert client.post("/api/stream/start", headers=headers, json={"speed": 20}).status_code == 200
        message = socket.receive_json()
        if message["type"] == "stream":
            message = socket.receive_json()
        assert message["type"] == "prediction"
        assert message["item"]["source"] == "replay"
        assert client.get(f"/api/transactions/{message['item']['id']}/explanation").status_code == 200
        paused = client.post("/api/stream/pause", headers=headers, json={}).json()
        assert not paused["running"] and paused["cursor"] > 0
        reset = client.post("/api/stream/reset", headers=headers, json={}).json()
        assert reset["cursor"] == 0
    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect("/ws/transactions", subprotocols=["fraudlens", session["id"], "incorrect"]):
            pass


def test_api_unavailable_without_model(tmp_path):
    settings = Settings(database=f"sqlite:///{tmp_path / 'no.sqlite'}", prime_rows=0)
    with TestClient(create_app(settings=settings, artifacts=tmp_path / "missing")) as client:
        assert client.get("/api/health").status_code == 503
        assert client.get("/api/models").status_code == 503
