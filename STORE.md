# Unsupported native graph blocks

These are verbatim copies of the 13 canonical `desmos` fences that produced no
geometry in the native graph audit. The source notes remain unchanged. Paths
and line numbers refer to the fence starts under `docs/`.

Audit result when collected: 83 of 96 fences produced geometry; 13 did not.
Diagnostics are from the native compiler and identify current support gaps,
not whether the blocks are valid in Desmos.

## 1. `NCERT-Science/AI-NOTES/MATHEMATICS/MATHEMATICS06-PERMUTATIONS_AND_COMBINATIONS-NOTES.md:738`

Diagnostics: `E_NATIVE_EXPRESSION`

```desmos
%view x=(-1,11) y=(-1000,4000000)
@objects [slider=(2,10,1)]: n=7
@permutations [color=blue, pointStyle=point, label="nPr", showLabel]: \operatorname{sequence}\left(\left(k,\frac{n!}{(n-k)!}\right),k,0,n\right)
@combinations [color=orange, pointStyle=point, label="nCr", showLabel]: \operatorname{sequence}\left(\left(k,\frac{n!}{k!\left(n-k\right)!}\right),k,0,n\right)
```

## 2. `NCERT-Science/AI-NOTES/MATHEMATICS/MATHEMATICS07-BINOMIAL_THEOREM-NOTES.md:529`

Diagnostics: `E_NATIVE_EXPRESSION`

```desmos
%view x=(-2,2) y=(-10,30)
@degree [slider=(1,6,1)]: n=3
@powerForm [color=blue, label="(1+x)^n", showLabel]: y=(1+x)^n
@expandedForm [color=orange, label="sum of binomial terms", showLabel]: y=\sum_{k=0}^{n}\binom{n}{k}x^k
```

## 3. `NCERT-Science/AI-NOTES/MATHEMATICS/MATHEMATICS08-SEQUENCES_AND_SERIES-NOTES.md:663`

Diagnostics: `E_NATIVE_EXPRESSION`

```desmos
%view x=(0,13) y=(-20,25)
@firstTerm [slider=(0.5,4,0.1)]: a=2
@ratio [slider=(-1.5,1.5,0.1)]: r=0.8
@terms [color=blue, pointStyle=point]: \operatorname{sequence}\left(\left(n,ar^{n-1}\right),n,1,12\right)
```

## 4. `NCERT-Science/AI-NOTES/MATHEMATICS/MATHEMATICS14-PROBABILITY-NOTES.md:587`

Diagnostics: `E_NATIVE_DOMAIN_RESTRICTION`, `E_NATIVE_EXPRESSION`

```desmos
%view x=(-0.1,0.7) y=(0,1.1)
@eventA [slider=(0,1,0.01)]: p=0.6
@eventB [slider=(0,1,0.01)]: q=0.5
@union [color=blue, lineWidth=2, label="P(A union B)", showLabel]: y=p+q-x\left\{\max(0,p+q-1)\le x\le\min(p,q)\right\}
@current [color=orange, pointSize=9, label="valid probability pair", showLabel]: \left(\frac{\max(0,p+q-1)+\min(p,q)}{2},p+q-\frac{\max(0,p+q-1)+\min(p,q)}{2}\right)
```

## 5. `NCERT-Science/AI-NOTES/PHYSICS/PHYSICS01-UNITS_AND_MEASUREMENTS-NOTES.md:1187`

Diagnostics: `E_NATIVE_EXPRESSION`

```desmos
%view x=(-12,9) y=(-1.5,1.5)
@baseline [color=#888888]: y=0
@coefficient [slider=(1,9,1)]: a=3
@order [color=#f39c12, label="N = a (drag me)", showLabel]: \left(\log_{10}(a),0.35\right)
@threshold [color=#e74c3c]: x=\log_{10}(5)
@earth [color=#2ecc71, label="Earth diameter, order 10^7", showLabel]: \left(\log_{10}(1.28)+7,-0.35\right)
@hydrogen [color=#4a9eff, label="H atom diameter, order 10^{-10}", showLabel]: \left(\log_{10}(1.06)-10,-0.35\right)
```

## 6. `NCERT-Science/AI-NOTES/PHYSICS/PHYSICS02-MOTION_IN_A_STRAIGHT_LINE-NOTES.md:1071`

Diagnostics: `E_NATIVE_EXPRESSION`

```desmos
f\left(x\right)=0.08x^{3}
h=1
m=\frac{f\left(4+h\right)-f\left(4-h\right)}{2h}
y=m\left(x-4-h\right)+f\left(4+h\right)
y=3.84\left(x-4\right)+f\left(4\right)
P_{1}=\left(4-h,f\left(4-h\right)\right)
P_{2}=\left(4+h,f\left(4+h\right)\right)
```

## 7. `NCERT-Science/AI-NOTES/PHYSICS/PHYSICS03-MOTION_IN_A_PLANE-NOTES.md:1505`

Diagnostics: `E_NATIVE_EXPRESSION`

```desmos
%view x=(-10,190) y=(-1,12)
@magnitudeA [slider=(0,10,0.1)]: A=5
@magnitudeB [slider=(0,10,0.1)]: B=3
@resultant [color=#2d70b3]: y=\sqrt{A^{2}+B^{2}+2AB\cos\left(\frac{\pi x}{180}\right)}
@parallel [color=#c74440, showLabel, label="Same direction"]: \left(0,A+B\right)
@perpendicular [color=#388c46, showLabel, label="Perpendicular"]: \left(90,\sqrt{A^{2}+B^{2}}\right)
@opposite [color=#6042a6, showLabel, label="Opposite directions"]: \left(180,\left|A-B\right|\right)
```

## 8. `NCERT-Science/AI-NOTES/PHYSICS/PHYSICS03-MOTION_IN_A_PLANE-NOTES.md:2480`

Diagnostics: `E_NATIVE_EXPRESSION`

```desmos
%view x=(0,60) y=(0,35)
@initialSpeed [slider=(0,40,1)]: v_{0}=20
@launchAngle [slider=(5,85,1)]: q=45
@gravity [slider=(8,11,0.1)]: g=9.8
@trajectory [color=#2d70b3]: y=x\tan\left(\frac{\pi q}{180}\right)-\frac{gx^{2}}{2v_{0}^{2}\cos^{2}\left(\frac{\pi q}{180}\right)}\left\{0\le x\le\frac{v_{0}^{2}\sin\left(\frac{2\pi q}{180}\right)}{g}\right\}
@range [color=#c74440, showLabel, label="Range"]: \left(\frac{v_{0}^{2}\sin\left(\frac{2\pi q}{180}\right)}{g},0\right)
@apex [color=#388c46, showLabel, label="Maximum height"]: \left(\frac{v_{0}^{2}\sin\left(\frac{2\pi q}{180}\right)}{2g},\frac{\left(v_{0}\sin\left(\frac{\pi q}{180}\right)\right)^{2}}{2g}\right)
```

## 9. `NCERT-Science/AI-NOTES/PHYSICS/PHYSICS05-WORK_ENERGY_AND_POWER-NOTES.md:1046`

Diagnostics: `E_NATIVE_EXPRESSION`

```desmos
%view x=(0,5.5) y=(-5,140)
@upperLimit [slider=(0,5,0.1)]: b=3
f(x)=7-2x+3x^2
y=f(x)
0\le y\le f(x)\left\{0\le x\le b\right\}
W=\int_{0}^{b}f(s)ds
@workPoint [color=#c74440, label="running work", showLabel]: \left(b,W\right)
```

## 10. `NCERT-Science/AI-NOTES/PHYSICS/PHYSICS05-WORK_ENERGY_AND_POWER-NOTES.md:1594`

Diagnostics: `E_NATIVE_EXPRESSION`

```desmos
%view x=(0,10) y=(-5,3)
@strength [slider=(1,6,0.5)]: A=4
@totalEnergy [slider=(-3,1,0.1)]: E=-1
@potentialCurve [color=#2d70b3]: y=-\frac{A}{x}
@energyLine [color=#388c46]: y=E
@turningPoint [color=#c74440, label="turning point", showLabel]: \left(-\frac{A}{E},E\right)\left\{E<0\right\}
```

## 11. `NCERT-Science/AI-NOTES/PHYSICS/PHYSICS05-WORK_ENERGY_AND_POWER-NOTES.md:1760`

Diagnostics: `E_NATIVE_EXPRESSION`

```desmos
%view x=(0,10.5) y=(-10,320)
@mass [slider=(0.5,3,0.5)]: m=2
@releaseHeight [slider=(1,10,0.5)]: H=8
g=10
@markedHeight [slider=(0,10,0.1)]: h=5
@potentialEnergy [color=#2d70b3]: y=mgx\left\{0\le x\le H\right\}
@kineticEnergy [color=#c74440]: y=mg\left(H-x\right)\left\{0\le x\le H\right\}
@totalEnergy [color=#000000]: y=mgH\left\{0\le x\le H\right\}
\left(h,mgh\right)\left\{h\le H\right\}
\left(h,mg\left(H-h\right)\right)\left\{h\le H\right\}
```

## 12. `NCERT-Science/AI-NOTES/PHYSICS/PHYSICS05-WORK_ENERGY_AND_POWER-NOTES.md:2141`

Diagnostics: `E_NATIVE_EXPRESSION`

```desmos
%view x=(-4,4) y=(-2,30)
@springConstant [slider=(1,6,0.5)]: k=4
@blockMass [slider=(0.5,4,0.5)]: m=1
@amplitude [slider=(0.5,3,0.1)]: A=2
@position [slider=(-3,3,0.1)]: p=1
@potentialEnergy [color=#2d70b3]: y=\frac{1}{2}kx^2
@kineticEnergy [color=#c74440]: y=\frac{1}{2}k\left(A^2-x^2\right)\left\{-A\le x\le A\right\}
@totalEnergy [color=#000000]: y=\frac{1}{2}kA^2\left\{-A\le x\le A\right\}
\left(p,\frac{1}{2}kp^2\right)\left\{-A\le p\le A\right\}
\left(p,\frac{1}{2}k\left(A^2-p^2\right)\right)\left\{-A\le p\le A\right\}
v=\sqrt{\frac{k}{m}\left(A^2-p^2\right)}
```

## 13. `NCERT-Science/AI-NOTES/PHYSICS/PHYSICS06-SYSTEM_OF_PARTICLES_AND_ROTATIONAL_MOTION-NOTES.md:2672`

Diagnostics: `E_NATIVE_EXPRESSION`

```desmos
A\ =\frac{1}{2}a_{ang}t^{2}+u_{ang}t\ +\ \phi
v_{ang}=u_{ang}+a_{ang}t
x^{2}+y^{2}\ =\ R^{2}
r=R\left(\cos A,\ \sin A\right)
r_{dir}=\frac{r}{R}
v=Rv_{ang}\left(-\sin A,\ \cos A\right)
v_{body}=v+r
v_{dir}=\frac{v}{Rv_{ang}}
a_{rad}=-R\left(v_{ang}\right)^{2}\left(r_{dir}\right)
a_{radbody}=a_{rad}+r
a_{tan}=Ra_{ang}\left(v_{dir}\right)
a_{tanbody}=a_{tan}+r
a_{net}=a_{rad}+a_{tan}
a_{netbody}=a_{net}+r
y_{r}\ =\ \tan\left(A\right)x\ \left\{x^{2}\le r.x^{2}\right\}\left\{\operatorname{sgn}\left(r.x\right)=\operatorname{sgn}\left(x\right)\right\}
y_{v}=\ -\cot\left(A\right)\left(x-r.x\right)\ +r.y\ \ \left\{\left(x-r.x\right)^{2\ }\le\left(v.x\right)^{2}\right\}\left\{\operatorname{sgn}\left(v.x\right)=\operatorname{sgn}\left(x-r.x\right)\right\}
y_{rad}=\tan\left(A\right)\left(x-r.x\right)+r.y\ \left\{\left(x-r.x\right)^{2}\le\left(a_{rad}.x\right)^{2}\right\}\left\{\operatorname{sgn}\left(a_{rad}.x\right)=\operatorname{sgn}\left(x-r.x\right)\right\}
y_{tan}=-\cot\left(A\right)\left(x-r.x\right)+r.y\ \left\{\left(x-r.x\right)^{2\ }\le\left(a_{tan}.x\right)^{2}\right\}\left\{\operatorname{sgn}\left(a_{tan}.x\right)=\operatorname{sgn}\left(x-r.x\right)\right\}
y_{net}=\tan\left(\arctan\left(-\frac{Ra_{ang}}{R\left(v_{ang}\right)^{2}}\right)+A\right)\left(x-r.x\right)+r.y\left\{\left(x-r.x\right)^{2\ }\le\left(a_{net}.x\right)^{2}\right\}\left\{\operatorname{sgn}\left(a_{net}.x\right)=\operatorname{sgn}\left(x-r.x\right)\right\}
@radius [slider=(1,5,0.1)]: R=3.54
@initialAngularSpeed [slider=(0,4,0.1)]: u_{ang}=1.72
@initialAngle [slider=(0,6.28,0.05)]: \phi=0.8
@angularAcceleration [slider=(-2,2,0.1)]: a_{ang}=-0.48
@elapsedTime [slider=(0,6,0.1)]: t=0
```
