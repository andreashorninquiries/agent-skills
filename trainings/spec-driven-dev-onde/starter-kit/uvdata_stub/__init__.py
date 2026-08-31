"""Stand-in for the UltraVision Data Access Library (DAL).

At the real training this package is replaced by the UltraVision SDK. The
shape of what it returns is deliberately the same: a nested configuration
object using UltraVision names and units, plus a raw A-scan array straight
off the acquisition. Everything the converter has to reason about --- units,
1-based element numbering, amplitude scaling, wedge delay --- behaves the way
the real DAL behaves.
"""

from .reader import UvAcquisition, read

__all__ = ["UvAcquisition", "read"]
