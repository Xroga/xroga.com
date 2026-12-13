import importlib.util, os, subprocess, sys
spec = importlib.util.spec_from_file_location('unix', 't/unix.py'); unix = importlib.util.module_from_spec(spec); spec.loader.exec_module(unix)
os.environ['XROGA_FRAME_IN_PICTURES'] = '1'
p = subprocess.run(['osascript', '-l', 'JavaScript', '-e', unix.MAC_FRAME, '200', '200', '120', '90'], capture_output=True, text=True, timeout=30)
print('PROBE rc', p.returncode, 'err', p.stderr.strip()[:600])
q = subprocess.Popen(['osascript', '-l', 'JavaScript', '-e', unix.MAC_FRAME, '200', '200', '300', '200']); import time; time.sleep(0.8)
subprocess.run(['screencapture', '-x', 't/frame.png']); q.wait()
