// Soma installer card: one small borderless window driven by the NSIS installer.
// NSIS writes "<dir>\soma-card.state" (ASCII) and reads "<dir>\soma-card.cmd"
// (UTF-16LE) for the user's decision. No plugin DLL, no shared memory, no COM server.
#define UNICODE
#define _UNICODE
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <windowsx.h>
#include <shellapi.h>
#include <dwmapi.h>

#ifndef DWMWA_WINDOW_CORNER_PREFERENCE
#define DWMWA_WINDOW_CORNER_PREFERENCE 33
#define DWMWCP_DEFAULT 0
#define DWMWCP_DONOTROUND 1
#define DWMWCP_ROUND 2
#endif

#include <gdiplus.h>
#include <cmath>
#include <cwctype>
#include <string>

using namespace Gdiplus;

namespace {

const wchar_t* kClass = L"SomaInstallerCard";
enum Phase { kSelect = 0, kProgress = 1, kDone = 2, kError = 3 };

int g_dpi = 96;
int g_w = 460, g_h = 300;
Phase g_phase = kSelect;
double g_shown = 0.0;
double g_started = 0.0;
bool g_doneSignal = false;
bool g_installing = false;
int g_hover = 0;
ULONGLONG g_doneAt = 0;
Image* g_logo = nullptr;
std::wstring g_statePath, g_cmdPath, g_installDir, g_errorText;
HANDLE g_parent = nullptr;

int S(int v) { return MulDiv(v, g_dpi, 96); }
float Sf(double v) { return static_cast<float>(v * static_cast<double>(g_dpi) / 96.0); }
double NowMs() { return static_cast<double>(GetTickCount64()); }

void FillRoundRect(Graphics& g, Brush& brush, float x, float y, float w, float h, float r) {
  if (w <= 0.0f || h <= 0.0f) return;
  GraphicsPath path;
  const float d = r * 2.0f;
  path.AddArc(x, y, d, d, 180, 90);
  path.AddArc(x + w - d, y, d, d, 270, 90);
  path.AddArc(x + w - d, y + h - d, d, d, 0, 90);
  path.AddArc(x, y + h - d, d, d, 90, 90);
  path.CloseFigure();
  g.FillPath(&brush, &path);
}

void DrawTextBlock(
    Graphics& g,
    const std::wstring& text,
    float x,
    float y,
    float w,
    float h,
    float size,
    Color color,
    INT style = FontStyleRegular,
    const wchar_t* face = L"Microsoft YaHei UI",
    bool ellipsis = false) {
  FontFamily family(face);
  Font font(&family, size, style, UnitPixel);
  SolidBrush brush(color);
  StringFormat format(StringFormatFlagsNoWrap);
  format.SetAlignment(StringAlignmentCenter);
  format.SetLineAlignment(StringAlignmentCenter);
  if (ellipsis) format.SetTrimming(StringTrimmingEllipsisCharacter);
  RectF rect(x, y, w, h);
  g.SetTextRenderingHint(TextRenderingHintClearTypeGridFit);
  g.DrawString(text.c_str(), static_cast<INT>(text.size()), &font, rect, &format, &brush);
}

std::wstring ExeDir() {
  wchar_t buffer[MAX_PATH * 2];
  const DWORD length = GetModuleFileNameW(nullptr, buffer, MAX_PATH * 2);
  std::wstring path(buffer, length);
  const size_t slash = path.find_last_of(L'\\');
  return slash == std::wstring::npos ? path : path.substr(0, slash);
}

void DrawCloseGlyph(Graphics& g) {
  const bool hot = g_hover == 2;
  SolidBrush background(hot ? Color(255, 0xF2, 0xF2, 0xF4) : Color(255, 255, 255, 255));
  FillRoundRect(g, background, Sf(416), Sf(12), Sf(28), Sf(28), Sf(8));
  Pen line(Color(255, 0x58, 0x58, 0x5E), Sf(1.3));
  line.SetStartCap(LineCapRound);
  line.SetEndCap(LineCapRound);
  g.DrawLine(&line, Sf(426), Sf(22), Sf(436), Sf(32));
  g.DrawLine(&line, Sf(436), Sf(22), Sf(426), Sf(32));
}

void DrawButton(
    Graphics& g,
    const std::wstring& label,
    float x,
    float y,
    float w,
    float h,
    bool hot) {
  SolidBrush fill(Color(255, hot ? 0x24 : 0x11, hot ? 0x24 : 0x11, hot ? 0x27 : 0x13));
  FillRoundRect(g, fill, x, y, w, h, Sf(10));
  DrawTextBlock(
      g,
      label,
      x,
      y,
      w,
      h,
      Sf(14),
      Color(255, 255, 255, 255),
      FontStyleRegular);
}

void Paint(HWND hwnd) {
  PAINTSTRUCT paint;
  HDC hdc = BeginPaint(hwnd, &paint);
  HDC memory = CreateCompatibleDC(hdc);
  HBITMAP bitmap = CreateCompatibleBitmap(hdc, g_w, g_h);
  HGDIOBJ previous = SelectObject(memory, bitmap);
  {
    Graphics g(memory);
    g.SetSmoothingMode(SmoothingModeAntiAlias);
    g.SetPixelOffsetMode(PixelOffsetModeHighQuality);
    g.SetCompositingQuality(CompositingQualityHighQuality);
    g.SetInterpolationMode(InterpolationModeHighQualityBicubic);

    SolidBrush background(Color(255, 255, 255, 255));
    g.FillRectangle(&background, 0, 0, g_w, g_h);
    Pen border(Color(255, 0xE6, 0xE6, 0xE9), Sf(1));
    g.DrawRectangle(
        &border,
        0.5f,
        0.5f,
        static_cast<float>(g_w) - 1.0f,
        static_cast<float>(g_h) - 1.0f);

    if (g_logo) {
      const float logoSize = Sf(58);
      g.DrawImage(g_logo, RectF((g_w - logoSize) / 2.0f, Sf(18), logoSize, logoSize));
    }
    DrawTextBlock(
        g,
        L"Soma",
        0,
        Sf(76),
        static_cast<float>(g_w),
        Sf(34),
        Sf(27),
        Color(255, 0x11, 0x11, 0x13),
        FontStyleBold,
        L"Segoe UI");

    if (g_phase == kSelect) {
      DrawTextBlock(
          g,
          L"安装到当前用户，已有数据不会受影响",
          0,
          Sf(118),
          static_cast<float>(g_w),
          Sf(22),
          Sf(13),
          Color(255, 0x70, 0x70, 0x76));
      DrawButton(g, L"安装", Sf(130), Sf(190), Sf(200), Sf(44), g_hover == 1);
      DrawCloseGlyph(g);
    } else if (g_phase == kProgress || g_phase == kDone) {
      DrawTextBlock(
          g,
          g_phase == kDone ? L"安装完成" : L"正在安装 Soma",
          0,
          Sf(120),
          static_cast<float>(g_w),
          Sf(28),
          Sf(19),
          Color(255, 0x11, 0x11, 0x13),
          FontStyleBold);
      DrawTextBlock(
          g,
          g_phase == kDone ? L"正在打开 Soma…" : L"请稍候，完成后会自动打开",
          0,
          Sf(150),
          static_cast<float>(g_w),
          Sf(22),
          Sf(13),
          Color(255, 0x70, 0x70, 0x76));

      const float trackX = Sf(70), trackY = Sf(202), trackW = Sf(320), trackH = Sf(6);
      SolidBrush track(Color(255, 0xEC, 0xEC, 0xEE));
      FillRoundRect(g, track, trackX, trackY, trackW, trackH, trackH / 2.0f);
      SolidBrush fill(Color(255, 0x11, 0x11, 0x13));
      FillRoundRect(
          g,
          fill,
          trackX,
          trackY,
          trackW * static_cast<float>(g_shown / 100.0),
          trackH,
          trackH / 2.0f);
      wchar_t percent[32];
      swprintf_s(percent, 32, L"%d%%", static_cast<int>(g_shown + 0.5));
      DrawTextBlock(
          g,
          percent,
          0,
          Sf(218),
          static_cast<float>(g_w),
          Sf(20),
          Sf(12),
          Color(255, 0x70, 0x70, 0x76));
    } else if (g_phase == kError) {
      DrawTextBlock(
          g,
          L"安装未完成",
          0,
          Sf(116),
          static_cast<float>(g_w),
          Sf(28),
          Sf(19),
          Color(255, 0x11, 0x11, 0x13),
          FontStyleBold);
      DrawTextBlock(
          g,
          g_errorText,
          Sf(50),
          Sf(146),
          static_cast<float>(g_w) - Sf(100),
          Sf(56),
          Sf(13),
          Color(255, 0x70, 0x70, 0x76),
          FontStyleRegular,
          L"Microsoft YaHei UI",
          true);
      DrawButton(g, L"关闭", Sf(130), Sf(218), Sf(200), Sf(42), g_hover == 5);
      DrawCloseGlyph(g);
    }
  }
  BitBlt(hdc, 0, 0, g_w, g_h, memory, 0, 0, SRCCOPY);
  SelectObject(memory, previous);
  DeleteObject(bitmap);
  DeleteDC(memory);
  EndPaint(hwnd, &paint);
}

int HitTest(int x, int y) {
  const int px = MulDiv(x, 96, g_dpi);
  const int py = MulDiv(y, 96, g_dpi);
  if (px >= 414 && px <= 446 && py >= 10 && py <= 42) {
    return g_phase == kProgress || g_phase == kDone ? 0 : 2;
  }
  if (g_phase == kSelect && px >= 130 && px <= 330 && py >= 190 && py <= 234) return 1;
  if (g_phase == kError && px >= 130 && px <= 330 && py >= 218 && py <= 260) return 5;
  return 0;
}

void WriteCmd(const std::wstring& name, const std::wstring& value) {
  const std::wstring temporary = name + L".tmp";
  HANDLE file = CreateFileW(
      temporary.c_str(),
      GENERIC_WRITE,
      0,
      nullptr,
      CREATE_ALWAYS,
      FILE_ATTRIBUTE_NORMAL,
      nullptr);
  if (file == INVALID_HANDLE_VALUE) return;
  DWORD written = 0;
  WriteFile(
      file,
      value.c_str(),
      static_cast<DWORD>(value.size() * sizeof(wchar_t)),
      &written,
      nullptr);
  CloseHandle(file);
  MoveFileExW(temporary.c_str(), name.c_str(), MOVEFILE_REPLACE_EXISTING);
}

std::wstring TrimNL(std::wstring value) {
  while (!value.empty() &&
         (value.back() == L'\n' || value.back() == L'\r' || value.back() == L' '))
    value.pop_back();
  return value;
}

std::wstring ReadState() {
  HANDLE file = CreateFileW(
      g_statePath.c_str(),
      GENERIC_READ,
      FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
      nullptr,
      OPEN_EXISTING,
      FILE_ATTRIBUTE_NORMAL,
      nullptr);
  if (file == INVALID_HANDLE_VALUE) return L"";
  char buffer[512];
  DWORD received = 0;
  std::string bytes;
  if (ReadFile(file, buffer, sizeof(buffer) - 1, &received, nullptr) && received > 0)
    bytes.assign(buffer, received);
  CloseHandle(file);
  if (bytes.empty()) return L"";
  return TrimNL(std::wstring(bytes.begin(), bytes.end()));
}

bool ParentAlive() {
  if (!g_parent) return true;
  return WaitForSingleObject(g_parent, 0) == WAIT_TIMEOUT;
}

bool DirWritable(const std::wstring& dir) {
  if (dir.size() < 4) return false;
  if (CreateDirectoryW(dir.c_str(), nullptr) == FALSE && GetLastError() != ERROR_ALREADY_EXISTS)
    return false;
  const std::wstring probe = dir + L"\\.soma-write-probe";
  HANDLE file = CreateFileW(
      probe.c_str(),
      GENERIC_WRITE,
      0,
      nullptr,
      CREATE_ALWAYS,
      FILE_ATTRIBUTE_TEMPORARY | FILE_FLAG_DELETE_ON_CLOSE,
      nullptr);
  if (file == INVALID_HANDLE_VALUE) return false;
  CloseHandle(file);
  return true;
}

void ApplyState() {
  const std::wstring state = ReadState();
  if (state.empty()) return;
  if (state.rfind(L"p|", 0) == 0) {
    const int percent = _wtoi(state.c_str() + 2);
    if (percent >= 0 && !g_doneSignal) {
      if (!g_installing) {
        g_installing = true;
        g_started = NowMs();
        g_phase = kProgress;
      }
    }
    return;
  }
  if (state == L"s|done") {
    g_doneSignal = true;
    return;
  }
  if (state == L"s|error") {
    g_phase = kError;
    if (g_errorText.empty()) g_errorText = L"安装程序没有完成，请关闭后重新运行安装包。";
    InvalidateRect(nullptr, nullptr, TRUE);
  }
}

void Tick(HWND hwnd) {
  if (g_phase == kProgress) {
    const double elapsed = (NowMs() - g_started) / 1000.0;
    double desired = 100.0;
    if (!g_doneSignal) {
      desired = 95.0 * (1.0 - std::exp(-elapsed / 1.8));
      if (desired > 95.0) desired = 95.0;
    }
    g_shown += (desired - g_shown) * 0.24;
    if (g_doneSignal && g_shown > 99.5) {
      g_shown = 100.0;
      g_phase = kDone;
      g_doneAt = GetTickCount64();
    }
    InvalidateRect(hwnd, nullptr, FALSE);
  } else if (g_phase == kDone) {
    // One card is enough: show completion briefly, then let NSIS launch Soma.
    if (g_doneAt && GetTickCount64() - g_doneAt > 650) {
      WriteCmd(g_cmdPath + L".finish", L"finish|launch");
      DestroyWindow(hwnd);
      return;
    }
    if (!ParentAlive()) DestroyWindow(hwnd);
  }
}

void CloseRequested(HWND hwnd) {
  if (g_phase == kSelect) {
    WriteCmd(g_cmdPath, L"cancel");
    DestroyWindow(hwnd);
    return;
  }
  if (g_phase == kError) {
    DestroyWindow(hwnd);
    return;
  }
  if (g_phase == kDone) {
    WriteCmd(g_cmdPath + L".finish", L"finish|launch");
    DestroyWindow(hwnd);
  }
}

void StartInstall(HWND hwnd) {
  if (!DirWritable(g_installDir)) {
    g_errorText = L"这个文件夹无法写入，请关闭后重新运行安装包。";
    g_phase = kError;
    InvalidateRect(hwnd, nullptr, FALSE);
    return;
  }
  WriteCmd(g_cmdPath, L"install|" + g_installDir);
  g_installing = true;
  g_started = NowMs();
  g_phase = kProgress;
  InvalidateRect(hwnd, nullptr, FALSE);
}

LRESULT CALLBACK WndProc(HWND hwnd, UINT message, WPARAM wParam, LPARAM lParam) {
  static int pollCounter = 0;
  switch (message) {
    case WM_PAINT:
      Paint(hwnd);
      return 0;
    case WM_ERASEBKGND:
      return 1;
    case WM_MOUSEMOVE: {
      const int hover = HitTest(GET_X_LPARAM(lParam), GET_Y_LPARAM(lParam));
      if (hover != g_hover) {
        g_hover = hover;
        InvalidateRect(hwnd, nullptr, FALSE);
      }
      TRACKMOUSEEVENT tracking{sizeof(tracking), TME_LEAVE, hwnd, 0};
      TrackMouseEvent(&tracking);
      return 0;
    }
    case WM_MOUSELEAVE:
      g_hover = 0;
      InvalidateRect(hwnd, nullptr, FALSE);
      return 0;
    case WM_LBUTTONDOWN: {
      const int hit = HitTest(GET_X_LPARAM(lParam), GET_Y_LPARAM(lParam));
      if (hit == 1) {
        StartInstall(hwnd);
        return 0;
      }
      if (hit == 2 || hit == 5) {
        CloseRequested(hwnd);
        return 0;
      }
      return 0;
    }
    case WM_SETCURSOR:
      if (LOWORD(lParam) == HTCLIENT) {
        POINT point{};
        GetCursorPos(&point);
        ScreenToClient(hwnd, &point);
        const int hit = HitTest(point.x, point.y);
        SetCursor(LoadCursor(nullptr, hit == 1 || hit == 2 || hit == 5 ? IDC_HAND : IDC_ARROW));
        return TRUE;
      }
      break;
    case WM_TIMER:
      if (wParam == 1) {
        ApplyState();
        Tick(hwnd);
        if (g_phase == kProgress && g_parent && ++pollCounter > 6) {
          pollCounter = 0;
          if (!ParentAlive()) {
            g_phase = kError;
            g_errorText = L"安装程序意外结束，请关闭后重新运行安装包。";
            InvalidateRect(hwnd, nullptr, FALSE);
          }
        }
      }
      return 0;
    case WM_NCHITTEST: {
      const LRESULT hit = DefWindowProc(hwnd, message, wParam, lParam);
      if (hit == HTCLIENT) {
        POINT point{GET_X_LPARAM(lParam), GET_Y_LPARAM(lParam)};
        ScreenToClient(hwnd, &point);
        if (HitTest(point.x, point.y) == 0) return HTCAPTION;
      }
      return hit;
    }
    case WM_KEYDOWN:
      if (wParam == VK_ESCAPE) {
        CloseRequested(hwnd);
        return 0;
      }
      break;
    case WM_SYSCOMMAND:
      if ((wParam & 0xFFF0) == SC_CLOSE) {
        CloseRequested(hwnd);
        return 0;
      }
      break;
    case WM_CLOSE:
      CloseRequested(hwnd);
      return 0;
    case WM_DESTROY:
      PostQuitMessage(0);
      return 0;
  }
  return DefWindowProc(hwnd, message, wParam, lParam);
}

std::wstring ArgValue(int argc, LPWSTR* argv, const wchar_t* name) {
  for (int i = 1; i + 1 < argc; ++i) {
    if (_wcsicmp(argv[i], name) == 0) return argv[i + 1];
  }
  return L"";
}

} // namespace

int APIENTRY WinMain(HINSTANCE instance, HINSTANCE, LPSTR, int) {
  SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);

  HDC screen = GetDC(nullptr);
  g_dpi = GetDeviceCaps(screen, LOGPIXELSX);
  ReleaseDC(nullptr, screen);
  g_w = S(460);
  g_h = S(300);

  GdiplusStartupInput gdiInput;
  ULONG_PTR gdiToken = 0;
  GdiplusStartup(&gdiToken, &gdiInput, nullptr);

  int argc = 0;
  LPWSTR* argv = CommandLineToArgvW(GetCommandLineW(), &argc);
  g_statePath = ArgValue(argc, argv, L"--state");
  g_cmdPath = ArgValue(argc, argv, L"--cmd");
  g_installDir = ArgValue(argc, argv, L"--dir");
  const std::wstring logoPath = ArgValue(argc, argv, L"--logo");
  const std::wstring parentPid = ArgValue(argc, argv, L"--parent");
  if (g_installDir.empty()) g_installDir = L"C:\\Program Files\\Soma";
  if (g_statePath.empty()) g_statePath = ExeDir() + L"\\state.txt";
  if (g_cmdPath.empty()) g_cmdPath = ExeDir() + L"\\cmd.txt";

  if (!parentPid.empty()) {
    g_parent = OpenProcess(
        SYNCHRONIZE | PROCESS_QUERY_LIMITED_INFORMATION,
        FALSE,
        static_cast<DWORD>(_wtoi(parentPid.c_str())));
  }

  const std::wstring logoFile = logoPath.empty() ? ExeDir() + L"\\card.png" : logoPath;
  g_logo = new Image(logoFile.c_str());
  if (g_logo->GetLastStatus() != Ok) {
    delete g_logo;
    g_logo = nullptr;
  }

  WNDCLASSEX windowClass{sizeof(windowClass)};
  windowClass.lpfnWndProc = WndProc;
  windowClass.hInstance = instance;
  windowClass.hCursor = LoadCursor(nullptr, IDC_ARROW);
  windowClass.lpszClassName = kClass;
  windowClass.style = CS_DROPSHADOW;
  RegisterClassEx(&windowClass);

  HWND window = CreateWindowExW(
      WS_EX_APPWINDOW,
      kClass,
      L"Soma 安装",
      WS_POPUP | WS_MINIMIZEBOX,
      CW_USEDEFAULT,
      CW_USEDEFAULT,
      g_w,
      g_h,
      nullptr,
      nullptr,
      instance,
      nullptr);
  if (!window) {
    if (g_logo) delete g_logo;
    GdiplusShutdown(gdiToken);
    if (argv) LocalFree(argv);
    return 1;
  }

  const DWORD corner = DWMWCP_ROUND;
  DwmSetWindowAttribute(window, DWMWA_WINDOW_CORNER_PREFERENCE, &corner, sizeof(corner));

  MONITORINFO monitor{sizeof(monitor)};
  GetMonitorInfo(MonitorFromWindow(window, MONITOR_DEFAULTTONEAREST), &monitor);
  const int x = monitor.rcWork.left + ((monitor.rcWork.right - monitor.rcWork.left) - g_w) / 2;
  const int y = monitor.rcWork.top + ((monitor.rcWork.bottom - monitor.rcWork.top) - g_h) / 2;
  SetWindowPos(window, nullptr, x, y, g_w, g_h, SWP_NOZORDER | SWP_NOACTIVATE);
  ShowWindow(window, SW_SHOW);
  UpdateWindow(window);
  SetTimer(window, 1, 30, nullptr);

  MSG message;
  while (GetMessageW(&message, nullptr, 0, 0) > 0) {
    TranslateMessage(&message);
    DispatchMessageW(&message);
  }

  if (g_parent) CloseHandle(g_parent);
  if (g_logo) delete g_logo;
  GdiplusShutdown(gdiToken);
  if (argv) LocalFree(argv);
  return 0;
}
