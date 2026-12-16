---
title: "Phone and other devices"
description: "Open LibrePhotos on your phone, with or without a password on your own computer"
sidebar_position: 1.5
---

This page is for the programs for [Windows](../installation/windows-standalone.md), [Mac](../installation/macos.md) and <Since version="1.9.0" /> [Linux](../installation/linux.md). With Docker, LibrePhotos is open for other devices from the start: open its address there and sign in.

<Since version="1.8.0" /> The Windows and Mac apps only open on the computer they run on until you say otherwise. Up to 1.7.0 that needed a command, and a start at login ignored it.

## Do I need a password? {#without-a-password}

<Since version="1.9.0" /> On Linux, yes: you choose one when LibrePhotos asks for your name. On Windows and a Mac,
no, as long as LibrePhotos only opens on your computer. Open LibrePhotos and you see your photos.

Anyone who uses your account on this computer can see your photos. Other accounts on the same computer cannot: LibrePhotos only lets in the window it opened itself.

If somebody else uses your computer, give them their own account in Windows or on your Mac. A password of LibrePhotos is no replacement for that: your photos are still files in your folders, and everyone who uses your account can open them there.

You can [let your computer ask who you are](#ask-each-time), or set a password in **Account menu > Profile**. You need a password as soon as other devices open LibrePhotos.

If LibrePhotos shows **Open your photos** instead of your photos, for example in another browser, click **Open LibrePhotos**. It opens a new window with your photos.

A password cannot be taken away again once you have one.

## Can my computer ask who I am instead? {#ask-each-time}

Yes. LibrePhotos can ask for what you use for your computer anyway: your PIN, face, fingerprint or password in Windows, Touch ID or the password on a Mac. You need no password for LibrePhotos.

Click **Let Windows ask who I am each time** (on a Mac **Let my Mac ask who I am each time**) when LibrePhotos asks for your name, or turn it on later in **Account menu > Profile**. Your computer asks at once, so that you know it works.

After that it asks

- when you open LibrePhotos and it was closed for 15 minutes, or your browser was closed since,
- when the program was ended, for example because the computer was off,
- after **Log out**,
- before you choose a password, change your e-mail address, open LibrePhotos for other devices, or turn this off again.

An open window stays open. Close it or lock the computer (**Windows key + L**, on a Mac **Control + Command + Q**) when you leave.

It keeps out people who sit down at your computer while you are away. It does not keep out people who know your PIN or password. And it only guards LibrePhotos: your photos are still files in your folders, and everyone who uses your account can open them there.

If your account in Windows has no password, Windows has nothing to ask for, and LibrePhotos says so. If you can no longer confirm it later, for example because you removed the password of your account in Windows, set a password for LibrePhotos with [the command](./managing-users.md#change-admin-password) and sign in with it.

As soon as you have a password for LibrePhotos, for example for your phone, you sign in with that, and your computer no longer asks.

## How do I open LibrePhotos on my phone? {#open-for-others}

On the computer where LibrePhotos runs:

1. <Since version="1.9.0" /> Click the phone icon (**Phone and family**) at the top right. Up to 1.8.0, open **Account menu > Admin area** and click **Show how** under **Phone and other devices**. That still works.
2. Choose a password if you have none. You also type it on your phone.
3. Click **Open it for other devices**. Windows or your Mac may ask about the network. Click **Allow**.

![The page Phone and other devices: For now, LibrePhotos only opens on this computer. Also use it on my phone or with my family. Phones and computers in your home network can open LibrePhotos then. Your password protects your photos. Your photos, albums and names all stay. A button: Open it for other devices.](/img/guide/phone-and-other-devices.webp)

Your photos, albums and names all stay. Phones and computers in your home network can open LibrePhotos now, and your password protects your photos.

On your phone:

1. Connect it to the same Wi-Fi as the computer.
2. Point the camera at the code on the computer, or type the address below it.
3. Sign in with your name and password.

The computer must be on, and LibrePhotos must run on it. The address can change, for example after the router was restarted; the page **Phone and other devices** always shows the current one.

It stays like this. LibrePhotos is open for other devices again whenever it runs, also when it starts with Windows or your Mac.

Give every family member [an account](./managing-users.md) and [share your photos with them](./sharing.md#sharing-photos-in-a-family).

## How do I back up my phone? {#back-up-your-phone}

<Since version="1.9.0" /> Click the phone icon (**Phone and family**) at the top right. Once your phone can open LibrePhotos, the page shows both ways:

- **Android, automatic**: install [UhuruPhotos](./mobile/index.md#uhuruphotos), sign in with the address on the page and turn on **Cloud backup & sync**.
- **iPhone, by hand**: scan the code, sign in and tap the upload icon at the top. There is no app for automatic backup from an iPhone yet. This works on Android too.

The photos go to your [upload folder](./upload.md#where-are-the-files-saved). Everyone with an account sees the icon, not only admins. Only an admin can open LibrePhotos for other devices first.

## Why can't my phone open it? {#trouble}

- Check that your phone uses your normal Wi-Fi, not mobile data and not a guest Wi-Fi.
- **Windows, the network**: open **Settings > Network & internet**, then **Wi-Fi** or **Ethernet** and your network. Choose **Private network**. With **Public network**, Windows lets nobody in.
- **Windows, the firewall**: if you clicked **Cancel** when Windows asked, open **Windows Security > Firewall & network protection > Allow an app through firewall** and tick LibrePhotos. Windows may want the password of an administrator of the PC.
- **Mac**: open **System Settings > Network > Firewall > Options** and allow **LibrePhotos Server**.
- <Since version="1.9.0" /> **Linux**: if your computer has a firewall, [open the port of LibrePhotos](../installation/linux.md#other-devices) in it.
- **LibrePhotos says that other devices cannot connect**: another program may be in the way. Restart the computer and try again. Your password is saved already.

This is for your home network. LibrePhotos answers over plain HTTP, so do not use it in a café or hotel, and do not open the port to the internet.

## How do I close it to other devices again? {#only-this-computer}

Open **Phone and other devices** on the computer and click **Only this computer again**. Other devices can no longer open LibrePhotos from then on. Your password stays, and so do the accounts of other people.

Do this before you take the computer to another network, for example in a hotel. Otherwise LibrePhotos is open for the devices there too, and only the passwords protect your photos.

## I forgot my password {#forgotten-password}

On the computer where LibrePhotos runs, open LibrePhotos. Under **Forgot your password?**, click **Choose a new one on this computer**. Windows or your Mac then asks if it is you:

- **Windows** asks for your PIN, your face or your fingerprint, or for the password you use for Windows.
- **Mac**: use Touch ID or type the password of your Mac.
- <Since version="1.9.0" /> **Linux**: LibrePhotos cannot ask there. The page names [the command](../installation/linux.md#forgotten-password) instead.

A new window opens after that. Type a new password there within an hour. All other devices have to sign in again.

Windows or the Mac does this check itself. LibrePhotos only hears yes or no, except for the password of Windows: LibrePhotos shows the window of Windows for it, passes it on to Windows and forgets it.

If such a window appears and you did not ask for it, click **Cancel**. It says that LibrePhotos asks, and why. Nothing changes without your confirmation. A window that nobody answers counts as cancelled after five minutes; if it is still open then, close it before you try again.

If your account in Windows has no password, there is nothing to check. LibrePhotos says so and changes nothing. Use [the command](./managing-users.md#change-admin-password) then, also when you cannot confirm it for another reason.

This is for the person who set up LibrePhotos. That person can set a new password for everyone else in **Admin area > Users**. On a phone or another computer the sign-in page only says where to do this.

If the sign-in page names a command instead, another program is in the way of a safe window. Restart the computer and try again, or use the command.

For Docker, see [How to change the admin password](./managing-users.md#change-admin-password).

## For administrators: started with `--host` {#host}

`run --host 0.0.0.0` still works as before and needs no choice on the page, which then says that LibrePhotos was started with an address of its own. To let the page decide, start LibrePhotos without `--host`. Sign-in without a password does not work with `--host`: if you have no password yet, the sign-in page on the computer asks you to choose one first.

How LibrePhotos keeps others out is described in [Without a password](../development/contribution/backend/without-password.md).
