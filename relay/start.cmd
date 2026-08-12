@echo off
REM ===========================================================================
REM  발표용 중계 실행 — 정적 서버 + WSS 중계 + 공개 HTTPS 터널
REM
REM  왜 터널이 필요한가:
REM    폰 카메라는 HTTPS 에서만 열린다. 그리고 이 노트북은 WebRTC 의 UDP 가
REM    막혀 있어서 P2P 가 안 붙는다. 터널로 받은 HTTPS 주소로 덱과 폰을
REM    모두 열면, 영상은 같은 오리진의 WSS(TCP 443)를 타고 넘어온다.
REM
REM  사용법:  relay\start.cmd   (이 창을 발표 내내 켜 둔다)
REM ===========================================================================
setlocal
cd /d "%~dp0\.."

echo.
echo   [1/2] 중계 서버 기동 (localhost:8080)
start "poke-relay" /min cmd /c "node relay\server.js"

timeout /t 2 /nobreak >nul

echo   [2/2] 공개 HTTPS 터널 여는 중...
echo.
echo   ---------------------------------------------------------------
echo    아래 https://....trycloudflare.com 주소를 그대로 쓴다.
echo      덱   : 그 주소 + /#/13
echo      폰   : 13번 슬라이드의 QR 을 찍으면 자동으로 붙는다
echo    창을 닫으면 중계가 끊긴다. 발표 내내 켜 둘 것.
echo   ---------------------------------------------------------------
echo.

REM --protocol http2 : 기본 QUIC(UDP)은 이 망에서 막힌다. TCP 로 내려간다.
tools\cloudflared.exe tunnel --url http://localhost:8080 --protocol http2 --no-autoupdate

echo.
echo   터널이 종료되었습니다. 중계 서버도 정리합니다.
taskkill /F /FI "WINDOWTITLE eq poke-relay*" >nul 2>&1
endlocal
