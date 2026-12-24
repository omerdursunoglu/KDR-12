"""Estimate relative, not metric, forward motion of the lower trail by tracking ground features."""
import cv2 as cv
import numpy as np

video = cv.VideoCapture('public/woodland.mp4')
fps = video.get(cv.CAP_PROP_FPS)
values = []
i = 0
prev = None
while True:
    ok, img = video.read()
    if not ok:
        break
    i += 1
    if i % 3:
        continue
    grey = cv.cvtColor(cv.resize(img, (800, 450)), cv.COLOR_BGR2GRAY)
    if prev is not None:
        mask = np.zeros_like(grey)
        mask[285:425, 160:640] = 255
        pts = cv.goodFeaturesToTrack(prev, 500, .002, 6, mask=mask)
        dest, valid, err = cv.calcOpticalFlowPyrLK(prev, grey, pts, None)
        use = (valid.ravel() == 1) & (err.ravel() < 25)
        x,y = (pts[use,0]-[400,225]).T
        dx = (dest-pts)[use,0,0]
        # Horizontal translation and roll are nuisance parameters.
        m = np.stack([np.ones_like(x),y,x*y,x*x],axis=1)
        keep = np.ones(len(x),bool)
        for _ in range(4):
            fit = np.linalg.lstsq(m[keep],dx[keep],rcond=None)[0]
            res = abs(m@fit-dx)
            keep = res < max(1,3*np.median(res))
        values.append(fit[2]*fps/3*150)
    prev=grey
series = np.array([np.median(values[i:i+8]) for i in range(0,len(values),8)])
smooth = np.convolve(np.pad(series,2,mode='edge'),[.1,.2,.4,.2,.1],mode='valid')
print('Relative flow per second:',series.round(3))
print('Smoothed normalisation:', np.clip(np.median(smooth)/smooth,.82,1.22).round(3).tolist())

# Preserve each source frame. Slow down fast sections by spacing timestamps
# proportionally to estimated motion. Exclude the camera's start/stop.
import subprocess
import tempfile
trim = (3, 28)
weights = np.clip(smooth / np.median(smooth), .52, 1.65)
indices = np.arange(trim[0]*fps,trim[1]*fps)
dt = np.interp(indices/fps, np.arange(len(weights))+.5, weights) / fps
timestamps = np.cumsum(dt)-dt[0]
with tempfile.NamedTemporaryFile(mode='w') as f:
    # Piecewise linear interpolation in half-second blocks
    t = np.r_[timestamps[::12],dt.sum()]
    parts = ['%.7f*clip(N-%d,0,12)'%(delta/12,12*i) for i,delta in enumerate(np.diff(t))]
    f.write("trim=start=3:end=28,settb=1/90000,setpts='("+'+'.join(parts)+")/TB'")
    f.flush()
    subprocess.run(['ffmpeg','-loglevel','error','-y','-i','public/woodland.mp4','-filter_script:v',f.name,'-vsync','vfr','-enc_time_base','1/2400','-c:v','libx264','-crf','24','-preset','fast','-g','36','-pix_fmt','yuv420p','-movflags','+faststart','-an','public/trail-flow.mp4'],check=True)
