import os
import sys
from unittest import TestCase, mock, skipUnless

from api.runtime.drives import (
    Drive,
    connected_drives,
    drive_of,
    linux_drives,
    mac_drives,
    names_a_drive,
    windows_drives,
)

REMOVABLE, FIXED, REMOTE, CDROM = 2, 3, 4, 5


class FakeVolumes:
    def __init__(self, **volumes):
        self.volumes = volumes
        self.asked_for_label = []

    def letters(self):
        return list(self.volumes)

    def kind(self, root):
        return self.volumes[root[0]][0]

    def label(self, root):
        self.asked_for_label.append(root)
        return self.volumes[root[0]][1]

    def share(self, letter):
        return self.volumes[letter][1]


class WindowsDrivesTest(TestCase):
    def test_every_drive_but_the_system_drive_is_named_like_in_the_explorer(self):
        volumes = FakeVolumes(
            C=(FIXED, "Windows"), D=(FIXED, ""), E=(REMOVABLE, "Fotos")
        )

        self.assertEqual(
            windows_drives(volumes, "C"),
            [Drive("D:\\", "D:"), Drive("E:\\", "Fotos (E:)")],
        )

    def test_an_empty_card_reader_is_left_out(self):
        volumes = FakeVolumes(F=(CDROM, None), G=(1, None))

        self.assertEqual(windows_drives(volumes, "C"), [])

    def test_a_network_drive_is_named_without_asking_its_server(self):
        volumes = FakeVolumes(Z=(REMOTE, r"\\nas\photo"))

        self.assertEqual(windows_drives(volumes, "C"), [Drive("Z:\\", "photo (Z:)")])
        self.assertEqual(volumes.asked_for_label, [])

    @skipUnless(sys.platform == "win32", "asks Windows")
    def test_windows_answers(self):
        system = os.environ["SYSTEMDRIVE"] + "\\"
        self.assertNotIn(system, [drive.path for drive in connected_drives()])

    def test_a_path_names_a_drive_by_its_letter(self):
        self.assertTrue(names_a_drive("e:\\Fotos", "win32", "C"))
        self.assertFalse(names_a_drive("C:\\Fotos", "win32", "C"))
        self.assertFalse(names_a_drive(r"\\nas\photo", "win32", "C"))


class MacDrivesTest(TestCase):
    def drives(self, names, mounted):
        with mock.patch("os.listdir", return_value=names):
            return mac_drives(
                "/Volumes", lambda path: os.path.basename(path) in mounted
            )

    def test_the_mounted_volumes_are_the_drives(self):
        names = ["fotos", "Macintosh HD", ".timemachine", "Backup", "leftover"]

        drives = self.drives(names, {"fotos", "Backup", ".timemachine"})

        self.assertEqual([drive.name for drive in drives], ["Backup", "fotos"])

    def test_without_volumes_there_are_no_drives(self):
        with mock.patch("os.listdir", side_effect=FileNotFoundError):
            self.assertEqual(mac_drives(), [])

    def test_the_drive_of_a_path(self):
        for platform, path, drive in (
            ("win32", "e:/Fotos\\1998\\a.jpg", "E:\\"),
            ("darwin", "/Volumes/Fotos/1998/a.jpg", "/Volumes/Fotos"),
            ("linux", "/mnt/nas/1998/a.jpg", "/mnt/nas"),
            ("linux", "/media/heinz/Fotos/a.jpg", "/media/heinz/Fotos"),
            ("linux", "/run/media/heinz/Fotos/a.jpg", "/run/media/heinz/Fotos"),
            ("linux", "/media/usb/a.jpg", "/media/usb"),
        ):
            with self.subTest(path=path):
                self.assertEqual(drive_of(path, platform), drive)

    def test_a_path_below_volumes_names_a_drive(self):
        self.assertTrue(names_a_drive("/Volumes/Fotos/1998", "darwin"))
        self.assertFalse(names_a_drive("/Users/heinz/Pictures", "darwin"))

    def test_the_link_to_the_system_disk_is_not_another_drive(self):
        with mock.patch("os.path.islink", return_value=True):
            self.assertFalse(names_a_drive("/Volumes/Macintosh HD/etc", "darwin"))


class LinuxDrivesTest(TestCase):
    MOUNTS = [
        b"/dev/sda2 / ext4 rw 0 0\n",
        b"proc /proc proc rw 0 0\n",
        b"/dev/sda3 /home ext4 rw 0 0\n",
        b"/dev/sdb1 /media/heinz/Fotos\\0401998 exfat rw 0 0\n",
        b"/dev/sdc1 /run/media/heinz/M\xc3\xbcnchen vfat rw 0 0\n",
        b"systemd-1 /mnt/nas autofs rw 0 0\n",
        b"//nas/photo /mnt/nas cifs rw 0 0\n",
        b"broken\n",
    ]

    def test_the_usual_mount_places_are_the_drives(self):
        drives = linux_drives(self.MOUNTS)

        self.assertEqual(
            [drive.name for drive in drives], ["Fotos 1998", "München", "nas"]
        )
        self.assertEqual(drives[0].path, "/media/heinz/Fotos 1998")

    def test_a_path_below_the_mount_places_names_a_drive(self):
        self.assertTrue(names_a_drive("/media/heinz/Fotos", "linux"))
        self.assertTrue(names_a_drive("/mnt/nas", "linux"))
        self.assertFalse(names_a_drive("/srv/photos", "linux"))
