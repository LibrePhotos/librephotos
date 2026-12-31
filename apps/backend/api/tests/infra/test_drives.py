import os
import plistlib
import subprocess
import sys
import tempfile
import time
import uuid
from unittest import TestCase, mock, skipUnless

from api.runtime.drives import (
    Drive,
    DriveIdentity,
    connected_drives,
    drive_identity,
    drive_of,
    drive_places,
    linux_drives,
    mac_drives,
    made_up,
    names_a_drive,
    same_drive,
    silent_drives,
    silent_windows_drives,
    windows_drives,
    windows_places,
    windows_system_drive,
)

REMOVABLE, FIXED, REMOTE, CDROM = 2, 3, 4, 5
SECONDS_BETWEEN_SERIALS = 2
DETACH_TRIES = 20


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

    def identity(self, root):
        name = self.label(root)
        return None if name is None else DriveIdentity("1234ABCD", name)

    def mounted(self, root):
        if self.kind(root) == REMOTE:
            raise AssertionError("the server of a network drive was asked")
        return {"E:\\": "volume-1", "F:\\": "volume-2"}.get(root, "")


class WindowsDrivesTest(TestCase):
    def test_every_drive_but_the_system_drive_is_named_like_in_the_explorer(self):
        volumes = FakeVolumes(
            C=(FIXED, "Windows"), D=(FIXED, ""), E=(REMOVABLE, "Fotos")
        )

        self.assertEqual(
            windows_drives(volumes, "C"),
            [Drive("D:\\", "D:"), Drive("E:\\", "Fotos (E:)")],
        )

    def test_the_system_drive_is_named_like_in_the_explorer_too(self):
        named = FakeVolumes(C=(FIXED, "Windows"), D=(FIXED, "Daten"))
        unnamed = FakeVolumes(C=(FIXED, ""))
        unreadable = FakeVolumes(C=(FIXED, None))

        self.assertEqual(
            windows_system_drive(named, "C"), Drive("C:\\", "Windows (C:)")
        )
        self.assertEqual(windows_system_drive(unnamed, "C"), Drive("C:\\", "C:"))
        self.assertEqual(windows_system_drive(unreadable, "C"), Drive("C:\\", "C:"))
        self.assertIsNone(windows_system_drive(FakeVolumes(D=(FIXED, "")), "C"))

    def test_an_empty_card_reader_is_left_out(self):
        volumes = FakeVolumes(F=(CDROM, None), G=(1, None))

        self.assertEqual(windows_drives(volumes, "C"), [])

    def test_a_network_drive_is_named_without_asking_its_server(self):
        volumes = FakeVolumes(Z=(REMOTE, r"\\nas\photo"))

        self.assertEqual(
            windows_drives(volumes, "C"), [Drive("Z:\\", "photo (Z:)", True)]
        )
        self.assertEqual(volumes.asked_for_label, [])

    def test_the_places_tell_two_drives_under_one_letter_apart(self):
        volumes = FakeVolumes(E=(FIXED, "Fotos"), F=(FIXED, "Fotos"), Z=(REMOTE, ""))

        self.assertEqual(windows_places(volumes), ("E volume-1", "F volume-2", "Z"))
        self.assertEqual(volumes.asked_for_label, [])

    def test_a_locked_drive_and_an_empty_card_reader_are_silent(self):
        volumes = FakeVolumes(
            C=(FIXED, None),
            D=(CDROM, None),
            E=(FIXED, None),
            F=(REMOVABLE, None),
            G=(FIXED, "Fotos"),
            Z=(REMOTE, None),
        )

        self.assertEqual(silent_windows_drives(volumes, "C"), ["E:\\", "F:\\"])
        self.assertNotIn("Z:\\", volumes.asked_for_label)

    @skipUnless(sys.platform == "win32", "asks Windows")
    def test_windows_answers(self):
        system = os.environ["SYSTEMDRIVE"] + "\\"
        self.assertNotIn(system, [drive.path for drive in connected_drives()])
        letter = system[0]
        mine = [place for place in drive_places() if place.startswith(letter)]
        self.assertRegex(mine[0], r"^[A-Z] \\\\\?\\Volume\{[0-9a-f-]+\}\\$")
        self.assertNotIn(system, silent_drives())

    @skipUnless(sys.platform == "win32", "asks Windows")
    def test_windows_identifies_the_drive(self):
        system = os.environ["SYSTEMDRIVE"] + "\\"

        self.assertRegex(drive_identity(system).volume, r"^[0-9A-F]{8}$")
        self.assertEqual(drive_identity(system), drive_identity(system))
        self.assertIsNone(drive_identity("?:\\"))

    def test_a_path_names_a_drive_by_its_letter(self):
        self.assertTrue(names_a_drive("e:\\Fotos", "win32", "C"))
        self.assertFalse(names_a_drive("C:\\Fotos", "win32", "C"))
        self.assertFalse(names_a_drive(r"\\nas\photo", "win32", "C"))


class SameDriveTest(TestCase):
    KNOWN = DriveIdentity("1234ABCD", "Fotos")

    def test_the_volume_and_its_name_make_the_drive(self):
        self.assertIs(same_drive(self.KNOWN, DriveIdentity("1234ABCD", "Fotos")), True)
        self.assertIs(same_drive(self.KNOWN, DriveIdentity("99990000", "Fotos")), False)

    def test_a_renamed_or_unreadable_drive_is_undecided(self):
        self.assertIsNone(same_drive(self.KNOWN, DriveIdentity("1234ABCD", "Neu")))
        self.assertIsNone(same_drive(self.KNOWN, None))
        self.assertIsNone(same_drive(None, self.KNOWN))


@skipUnless(sys.platform == "darwin", "attaches disk images")
class MacIdentityTest(TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = folder.name
        self.disks = {}

    def image(self, name, file_system):
        path = os.path.join(self.folder, f"{name}.dmg")
        subprocess.run(
            ["hdiutil", "create", "-size", "40m", "-fs", file_system]
            + ["-volname", "OBDFOTOS", path],
            check=True,
            capture_output=True,
        )
        return path

    def attach(self, image):
        answer = subprocess.run(
            ["hdiutil", "attach", "-plist", "-nobrowse", image],
            check=True,
            capture_output=True,
        )
        entities = plistlib.loads(answer.stdout)["system-entities"]
        mounted = [entity for entity in entities if "mount-point" in entity]
        volume = mounted[0]["mount-point"]
        names = [entity["dev-entry"] for entity in entities]
        self.disks[volume] = min(names, key=lambda name: (len(name), name))
        return volume

    def detach(self, volume):
        disk = self.disks[volume]
        for _ in range(DETACH_TRIES):
            answer = subprocess.run(
                ["hdiutil", "detach", "-force", disk], capture_output=True, check=False
            )
            if not os.path.exists(disk):
                return
            time.sleep(1)
        self.fail(answer.stderr)

    def test_a_drive_is_known_again_after_it_was_unplugged(self):
        for file_system in ("ExFAT", "HFS+", "APFS"):
            with self.subTest(file_system=file_system):
                mine = self.image(f"mine-{file_system[:2]}", file_system)
                time.sleep(SECONDS_BETWEEN_SERIALS)
                other = self.image(f"other-{file_system[:2]}", file_system)
                volume = self.attach(mine)
                first = drive_identity(volume)
                self.detach(volume)
                in_the_way = self.attach(other)
                self.addCleanup(self.detach, in_the_way)
                again = self.attach(mine)
                self.addCleanup(self.detach, again)

                self.assertNotEqual(again, volume)
                self.assertIsNotNone(first)
                self.assertIs(same_drive(first, drive_identity(again)), True)
                self.assertIs(same_drive(first, drive_identity(in_the_way)), False)

    def test_the_mounted_drives_are_listed_with_their_device(self):
        volume = self.attach(self.image("mine", "HFS+"))

        self.assertIn(volume, [drive.path for drive in connected_drives()])
        self.assertFalse(any(drive.remote for drive in connected_drives()))
        mine = [place for place in drive_places() if place.startswith(f"{volume} ")]
        self.assertEqual(len(mine), 1)
        self.assertIn(" /dev/disk", mine[0])
        self.detach(volume)
        self.assertNotIn(mine[0], drive_places())

    def test_a_fat_drive_is_never_taken_for_another_one(self):
        mine = self.image("mine", "MS-DOS")
        volume = self.attach(mine)
        first = drive_identity(volume)
        self.assertIsNotNone(first)
        for _ in range(3):
            self.detach(volume)
            volume = self.attach(mine)
            self.assertIsNot(same_drive(first, drive_identity(volume)), False)
        self.detach(volume)


class MadeUpIdentityTest(TestCase):
    def test_a_random_one_counts_only_where_the_drive_stores_it(self):
        random = uuid.UUID("35756a9b-43fd-47d0-b916-66947d78a786")
        from_the_serial = uuid.UUID("1ae65432-4359-3f26-b153-c80face333bf")

        self.assertTrue(made_up(random, "msdos"))
        self.assertTrue(made_up(random, "smbfs"))
        self.assertFalse(made_up(random, "apfs"))
        self.assertFalse(made_up(from_the_serial, "msdos"))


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

    def test_a_network_volume_is_not_asked(self):
        with mock.patch("os.listdir", return_value=["fotos", "nas"]):
            asked = []
            drives = mac_drives(
                "/Volumes",
                lambda path: asked.append(path) or True,
                remote={os.path.join("/Volumes", "nas")},
            )

        self.assertEqual([drive.remote for drive in drives], [False, True])
        self.assertEqual([os.path.basename(path) for path in asked], ["fotos"])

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
        self.assertEqual([drive.remote for drive in drives], [False, False, True])

    def test_a_path_below_the_mount_places_names_a_drive(self):
        self.assertTrue(names_a_drive("/media/heinz/Fotos", "linux"))
        self.assertTrue(names_a_drive("/mnt/nas", "linux"))
        self.assertFalse(names_a_drive("/srv/photos", "linux"))
