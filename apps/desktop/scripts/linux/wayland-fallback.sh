
if ! /sbin/ldconfig -p 2> /dev/null | grep -q 'libwayland-server\.so\.0'; then
  export LD_LIBRARY_PATH="$APPDIR/usr/lib/without-system${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
fi
