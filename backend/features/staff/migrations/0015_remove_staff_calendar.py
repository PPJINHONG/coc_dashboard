from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [('staff', '0014_staff_dates_and_shared_choices')]

    operations = [migrations.DeleteModel(name='StaffCalendarEvent')]
