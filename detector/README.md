# DET — AI 탐지 노드 (Python)

영상 프레임 재생, 객체 탐지, DETECTION 송신(IF-02), 영상 프레임 송신(IF-04, ADR-001). 한 프로세스(`python -m ugvc_det`)이고 asyncio 단일 스레드다. MVP의 탐지기는 결정적 스텁이다(ADR-004).

## 구성

- `ugvc_det/app.py`, `__main__.py`: 실행 본체. 10Hz 예정 시각마다 프레임 하나를 내고 DETECTION(UDP, 기본 GW 127.0.0.1:15002)과 IF-04 영상을 보낸다. 시계·epoch·sleep을 주입할 수 있어 가짜 시계로 시험한다. UDP 송신 OSError는 실패가 시작될 때와 회복될 때만 한 줄 기록하고 멈추지 않는다
- `ugvc_det/frames.py`: `FrameSource`(디렉터리의 `*.jpg`를 이름순으로 읽어 두고 끝나면 처음부터 재생)와 `jpeg_size`(baseline SOF에서 너비·높이를 읽는 순수 파서). img_w·img_h는 항상 JPEG에서 읽는다. 시작할 때 모든 파일을 검증한다
- `ugvc_det/detector.py`: 교체 가능한 탐지기 자리 `Detector`(프레임 → `RawObject`)와 송신 규칙 `to_detection`(ICD 6.2). 규칙은 탐지기 밖에 있어 탐지기를 바꿔도 그대로다
- `ugvc_det/stub.py`: 결정적 스텁 `StubDetector`. 결과는 frame_id만으로 정한다(50프레임 = 5초 주기)
- `ugvc_det/video.py`: IF-04 서버 `VideoServer`(websockets), HMI마다 최신 1프레임만 두는 `LatestSlot`, 2.0초 ping 판정 `PingJudge`
- `ugvc_det/schedule.py`: SIM과 같은 예정 시각 `Schedule`(DET는 `ugvc_sim`을 가져오지 않아 복사했다)
- `python/ugvc_proto/detection.py`: DETECTION codec(SIM·DET 공용 `ugvc_proto`)

## 동작 규칙

- **프레임마다 DETECTION 1개 (REQ-AI-004)**: 객체가 없어도 count 0으로 보낸다. frame_id는 0부터 1씩 늘고(u32 다음은 0), 건너뛴 주기는 frame_id를 쓰지 않는다. DETECTION seq는 따로 센다. capture_ts는 프레임을 낸 시각(epoch ms)이고 DETECTION과 IF-04 메시지가 같은 값을 쓴다
- **송신 규칙(ICD 6.2)**: 신뢰도를 0.0001 단위로 반올림한 뒤 5000 미만이면 보내지 않고(0.49996은 남고 0.49994는 버림), 표 6-3에 없는 클래스는 UNKNOWN(255), 박스는 이미지 안으로 잘라 너비·높이가 0이면 버리며, 32개를 넘으면 신뢰도 내림차순(같으면 탐지기가 낸 순서) 앞 32개만 보낸다
- **스텁 패턴**: k = frame_id % 50. k 10~24 PERSON 0.91(이동)과 임계값 미만 VEHICLE 0.30, k 30~44 VEHICLE 0.82·ARMORED_VEHICLE 0.67·표에 없는 클래스 0.55(오른쪽이 잘림), 나머지는 count 0. 모든 클래스가 1.0초 넘게 사라졌다 다시 나타나 NEW_TARGET을 시연할 수 있다
- **IF-04 (REQ-AI-005)**: `ws://<host>:<port>/video`(기본 127.0.0.1:8081). 다른 경로는 404, 동시 접속 4개 초과(핸드셰이크 중 포함)는 503. 접속한 뒤에 낸 프레임부터 보내고, HMI마다 대기 프레임은 최신 1개다. 앞 프레임이 DET를 다 떠난 뒤(송신 버퍼·커널 송신 큐가 빈 뒤)에만 다음 프레임을 꺼내므로 느린 HMI에 옛 프레임이 쌓이지 않는다(SDD 10.5). `publish`는 기다리지 않으므로 느린 HMI는 프레임을 건너뛸 뿐 프레임 생성·DETECTION·다른 HMI는 영향이 없다. 2초마다 판정해 받은 것이 없으면 ping, 그다음에도 없으면 close 프레임 없이 끊고 사유를 stderr에 한 줄 쓴다. HMI가 보낸 메시지는 무시한다(받은 것으로는 센다)
- **영상 프레임**: `testdata/video/stub/`의 JPEG 50장(`tools/gen_det_frames.py`가 만들고 Pillow는 이때만 필요). 파일 번호가 frame_id % 50과 같아 HMI 박스가 도형 위에 놓인다. 스텁 패턴을 바꾸면 다시 만든다

## 실행

```bash
PYTHONPATH=../python:. python3 -m ugvc_det [--gw-host 127.0.0.1] [--gw-port 15002] [--video-host 127.0.0.1] [--video-port 8081] [--frames DIR] [--count N] [-v]
```

시작하면 stderr에 `IF-04 ws://<host>:<port>/video` 배너를 쓴다(`--video-port 0`이면 OS가 고른 포트). 다른 PC의 HMI가 받으려면 `--video-host 0.0.0.0`으로 실행한다. 표준출력은 JSON 한 줄씩(`send_error`·`send_ok`, `-v`일 때 `frame`)이다. 의존성은 `websockets>=13`이다.

## 시험

```bash
cd detector && python3 -m pytest      # 단위·서버 시험 (가짜 시계, 실제 소켓)
```

DET → GW 통합 시험은 `tests/integration/test_det_gw.py`(GW 바이너리 필요)다.
