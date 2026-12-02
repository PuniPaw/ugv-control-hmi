"""프레임 송신의 예정 시각 (10Hz). 시각은 호출자가 넣는다 (단조 시계 초). SIM의 Schedule과 같은 규칙이다 (DET는 ugvc_sim을 가져오지 않는다)."""
from __future__ import annotations


class Schedule:
    """예정 시각을 처리할 때마다 한 주기씩 더한다.

    처리한 시각이 아니라 예정 시각에 더하므로 늦음이 쌓이지 않는다. 한 주기 넘게 늦었으면 밀린 몫을 몰아 보내지 않고
    지금부터 다시 잰다. 주기를 부동소수로 더해 가므로 서로 다른 주기의 예정 시각은 정수 초에서도 정확히 겹치지 않을 수 있다
    (예: 0.1을 30번 더하면 3.0보다 조금 크다).
    """

    def __init__(self, start: float, period_s: float):
        self.period = period_s
        self.due = start

    def advance(self, now: float) -> None:
        """이번 예정 시각을 처리했다. 다음 예정 시각으로 넘어가되, 그 시각도 이미 지났으면 now부터 다시 잰다."""
        self.due += self.period
        if self.due <= now:
            self.due = now + self.period
