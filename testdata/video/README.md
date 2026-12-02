# 시험·시연용 영상 프레임

`stub/000.jpg` ~ `049.jpg`: DET 스텁 탐지기(`detector/ugvc_det/stub.py`)용 640x480 baseline JPEG 50장(약 234 KiB)이다. k번째 파일은 스텁 패턴의 k번째 프레임에 있는 객체를 도형으로 그려, HMI가 그리는 박스가 도형 위에 놓인다.
DET는 이름순으로 재생하고 끝나면 처음으로 돌아가므로 파일 번호가 frame_id % 50과 같다.
`python3 tools/gen_det_frames.py`(Pillow 필요)로 다시 만든다. 스텁 패턴이나 주기를 바꾸면 반드시 다시 만들어 커밋한다.
